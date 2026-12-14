import { useState, useEffect, useRef, useCallback } from "react";
import * as Y from "yjs";
import { socket } from "../config/socket";
import api from "../config/api";
import toast from "react-hot-toast";

const OFFLINE_STORAGE_PREFIX = "meetup_workspace_offline_";

// Browser-safe base64 encoding and decoding for CRDT Uint8Array payloads
const uint8ToBase64 = (uint8) => {
    if (typeof Buffer !== "undefined") {
        return Buffer.from(uint8).toString("base64");
    }
    const CHUNK_SIZE = 8192;
    let binary = "";
    for (let i = 0; i < uint8.length; i += CHUNK_SIZE) {
        binary += String.fromCharCode.apply(null, uint8.subarray(i, i + CHUNK_SIZE));
    }
    return btoa(binary);
};

const base64ToUint8 = (base64) => {
    if (typeof Buffer !== "undefined") {
        return new Uint8Array(Buffer.from(base64, "base64"));
    }
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
};

export const useWorkspace = (roomId, user, canEdit = true, token = null) => {
    // Current active tool: 'notes' | 'whiteboard' | 'code'
    const [activeTool, setActiveTool] = useState("notes");

    // Sync status: 'saved' | 'syncing' | 'offline' | 'error'
    const [syncStatus, setSyncStatus] = useState("offline");
    const [lastSavedTime, setLastSavedTime] = useState(new Date());
    const [queuedUpdatesCount, setQueuedUpdatesCount] = useState(0);

    // Ephemeral remote presence cursors: socketId -> { userId, userName, docType, cursor, selection, activeTool, isTyping }
    const [remotePresences, setRemotePresences] = useState(new Map());

    // Y.Docs per tool: 'notes' -> Y.Doc, 'code' -> Y.Doc, 'whiteboard' -> Y.Doc
    const ydocsRef = useRef({
        notes: new Y.Doc(),
        code: new Y.Doc(),
        whiteboard: new Y.Doc(),
    });

    // Offline queue storage key
    const offlineStorageKey = user?.id && roomId ? `${OFFLINE_STORAGE_PREFIX}${user.id}_${roomId}` : null;

    // Load offline queue
    const getOfflineQueue = useCallback(() => {
        if (!offlineStorageKey) return [];
        try {
            const data = localStorage.getItem(offlineStorageKey);
            return data ? JSON.parse(data) : [];
        } catch (e) {
            console.error("Failed to read offline queue:", e);
            return [];
        }
    }, [offlineStorageKey]);

    // Save offline queue
    const saveOfflineQueue = useCallback((queue) => {
        if (!offlineStorageKey) return false;
        try {
            if (queue.length === 0) {
                localStorage.removeItem(offlineStorageKey);
            } else {
                localStorage.setItem(offlineStorageKey, JSON.stringify(queue));
            }
            setQueuedUpdatesCount(queue.length);
            return true;
        } catch (e) {
            console.error("Failed to persist offline queue:", e);
            setSyncStatus("error");
            toast.error("Local storage full. Keep this tab open and copy unsaved work.");
            return false;
        }
    }, [offlineStorageKey]);

    // Keep edits until a server ACK. A socket reconnect alone does not grant room access.
    const membership = useRef(null);
    const running = useRef(null);
    const retry = useRef(null);
    const drainOfflineQueue = useCallback(async function drain() {
        const session = membership.current;
        if (!session?.canEdit || !session.ready || running.current === session) return;
        running.current = session;
        try {
            while (membership.current === session && socket.connected) {
                const item = getOfflineQueue()[0];
                if (!item) {
                    setSyncStatus("saved");
                    setLastSavedTime(new Date());
                    break;
                }
                setSyncStatus("syncing");
                const res = await socket.timeout(8000).emitWithAck("workspace:update", item);
                if (membership.current !== session) break;
                if (!["ok","duplicate"].includes(res?.status)) {
                    if (["PERMISSION_DENIED","PAYLOAD_TOO_LARGE"].includes(res?.code)) {
                        setSyncStatus("error");
                        return;
                    }
                    throw new Error("Retry");
                }
                if(!saveOfflineQueue(getOfflineQueue().filter(x => x.opId !== item.opId)))return;
            }
        } catch {
            if (membership.current === session) {
                setSyncStatus("offline");
                clearTimeout(retry.current);
                retry.current = setTimeout(drain, 2000);
            }
        } finally {
            if (running.current === session) running.current = null;
        }
    },[getOfflineQueue,saveOfflineQueue]);

    const sendUpdate = useCallback((docType, update) => {
        if (!canEdit || membership.current?.canEdit === false) return;
        const queue = getOfflineQueue();
        queue.push({ roomId, docType, opId: crypto.randomUUID(), update: uint8ToBase64(update) });
        if (!saveOfflineQueue(queue))return;
        if (!membership.current?.ready) setSyncStatus("offline");
        else drainOfflineQueue();
    },[canEdit,roomId,getOfflineQueue,saveOfflineQueue,drainOfflineQueue]);

    // Setup Socket.IO workspace listeners and Y.Doc event bindings
    useEffect(() => {
        if (!roomId) return;

        const docs = ydocsRef.current;

        // 1. Hook up local Yjs update listeners for each tool doc
        const unsubs = ["notes", "code", "whiteboard"].map((docType) => {
            const doc = docs[docType];
            const handleUpdate = (update, origin) => {
                // If update came from the server or remote peer, do NOT echo back to server!
                if (origin === "server" || origin === "remote") return;
                sendUpdate(docType, update);
            };
            doc.on("update", handleUpdate);
            return () => doc.off("update", handleUpdate);
        });

        // 2. Incoming remote updates from server broadcast
        const handleRemoteUpdate = ({ docType, update, roomId: incoming }) => {
            if (!membership.current || incoming !== roomId || !update) return;
            const doc = docs[docType || "notes"];
            if (doc) {
                const binary = base64ToUint8(update);
                Y.applyUpdate(doc, binary, "remote");
                setLastSavedTime(new Date());
            }
        };

        // 3. Incoming document sync response (fallback if not in ack)
        const handleDocSync = ({ docType, update }) => {
            if (!update) return;
            const doc = docs[docType || "notes"];
            if (doc) {
                const binary = base64ToUint8(update);
                Y.applyUpdate(doc, binary, "server");
                setSyncStatus("saved");
            }
        };

        // 4. Remote presence updates
        const handleRemotePresence = (data) => {
            if (!data?.socketId || data.socketId === socket.id) return;
            setRemotePresences((prev) => {
                const updated = new Map(prev);
                updated.set(data.socketId, data);
                return updated;
            });
        };

        const handlePresenceLeave = ({ socketId }) => {
            setRemotePresences((prev) => {
                const updated = new Map(prev);
                updated.delete(socketId);
                return updated;
            });
        };

        const handleDisconnect = () => {
            clearTimeout(retry.current);
            membership.current = null;
            setRemotePresences(new Map());
            setSyncStatus("offline");
        };
        const handleJoin = async (info) => {
            if (info.roomId !== roomId || info.user?.socketId !== socket.id) return;
            clearTimeout(retry.current);
            const session = {canEdit:info.canEdit, ready:false};
            membership.current = session;
            setSyncStatus("syncing");
            try {
                for (const item of getOfflineQueue()) {
                    if (info.canEdit && docs[item.docType]) Y.applyUpdate(docs[item.docType],base64ToUint8(item.update),"server");
                }
                await Promise.all(Object.entries(docs).map(async ([docType,doc])=>{
                    const res = await socket.timeout(10000).emitWithAck("workspace:get-doc",{
                        roomId,docType,stateVector:uint8ToBase64(Y.encodeStateVector(doc))
                    });
                    if (membership.current !== session) return;
                    if (res?.status !== "ok") throw new Error("Sync incomplete");
                    if (res.data?.update) Y.applyUpdate(doc,base64ToUint8(res.data.update),"server");
                }));
                if (membership.current !== session) return;
                session.ready = true;
                if (info.canEdit) drainOfflineQueue();
                else setSyncStatus("saved");
            } catch {
                if (membership.current !== session) return;
                setSyncStatus("error");
                retry.current = setTimeout(()=>handleJoin(info),3000);
            }
        };
        socket.on("workspace:update", handleRemoteUpdate);
        socket.on("workspace:doc-sync", handleDocSync);
        socket.on("workspace:presence", handleRemotePresence);
        socket.on("workspace:presence-leave", handlePresenceLeave);
        socket.on("room-joined", handleJoin);
        socket.on("disconnect", handleDisconnect);

        setSyncStatus("offline");

        // Initial count of queued items
        const initialQueue = getOfflineQueue();
        setQueuedUpdatesCount(initialQueue.length);

        return () => {
            membership.current = null;
            clearTimeout(retry.current);
            unsubs.forEach((unsub) => unsub());
            socket.off("workspace:update", handleRemoteUpdate);
            socket.off("workspace:doc-sync", handleDocSync);
            socket.off("workspace:presence", handleRemotePresence);
            socket.off("workspace:presence-leave", handlePresenceLeave);
            socket.off("room-joined", handleJoin);
            socket.off("disconnect", handleDisconnect);
        };
    }, [roomId, sendUpdate, drainOfflineQueue, getOfflineQueue]);

    // Throttle emit presence updates (e.g. mouse move, selection, cursor)
    const lastPresenceEmitRef = useRef(0);
    const updatePresence = useCallback((presenceData) => {
        if (!membership.current?.ready || !socket.connected || !roomId) return;
        const now = Date.now();
        if (now - lastPresenceEmitRef.current < 40) return; // 25fps max
        lastPresenceEmitRef.current = now;

        socket.emit("workspace:presence", {
            roomId,
            docType: activeTool,
            activeTool,
            ...presenceData,
        });
    }, [roomId, activeTool]);

    // Version management: Create Named Version
    const createVersion = useCallback(async (versionName, docType = activeTool) => {
        if (!token) return;
        try {
            const res = await api.post(`/api/meetings/${roomId}/workspace/versions`, {
                versionName,
                docType,
            }, {
                headers: { Authorization: `Bearer ${token}` }
            });
            toast.success(`Version "${versionName}" saved!`);
            return res.data?.version;
        } catch (err) {
            const msg = err.response?.data?.error || "Failed to create version";
            toast.error(msg);
            throw err;
        }
    }, [roomId, activeTool, token]);

    // Version management: Restore Version
    const restoreVersion = useCallback(async (versionId, docType = activeTool) => {
        if (!token) return;
        try {
            const res = await api.post(`/api/meetings/${roomId}/workspace/versions/${versionId}/restore`, {
                docType,
            }, {
                headers: { Authorization: `Bearer ${token}` }
            });
            toast.success("Document restored to selected version!");
            // Re-sync current doc to apply restored state
            if (membership.current?.ready) {
                const state = await socket.timeout(8000).emitWithAck("workspace:get-doc", {roomId,docType});
                if (state?.data?.update) Y.applyUpdate(ydocsRef.current[docType],base64ToUint8(state.data.update),"server");
            }
            return res.data;
        } catch (err) {
            const msg = err.response?.data?.error || "Failed to restore version";
            toast.error(msg);
            throw err;
        }
    }, [roomId, activeTool, token]);

    return {
        activeTool,
        setActiveTool,
        syncStatus,
        lastSavedTime,
        queuedUpdatesCount,
        remotePresences,
        updatePresence,
        createVersion,
        restoreVersion,
        retrySync: drainOfflineQueue,
        ydocs: ydocsRef.current,
    };
};
