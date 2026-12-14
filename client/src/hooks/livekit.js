import api from "../config/api";
import { Room, RoomEvent, Track } from "livekit-client";

export async function connectMedia(roomId, stream, onUsers) {
  const { data } = await api.post(
    `/api/meetings/${encodeURIComponent(roomId)}/media`,
  );
  const room = new Room();
  function refresh() {
    onUsers(
      Array.from(room.remoteParticipants.values(), (p) => {
        const video = p.getTrackPublication(Track.Source.Camera);
        const audio = p.getTrackPublication(Track.Source.Microphone);
        const tracks = [audio, video].flatMap((pub) =>
          pub?.track ? [pub.track.mediaStreamTrack] : [],
        );
        return {
          userId: p.identity,
          userName: p.name,
          socketId: p.sid,
          stream: new MediaStream(tracks),
          audioEnabled: !!audio && !audio.isMuted,
          videoEnabled: !!video && !video.isMuted,
        };
      }),
    );
  }
  for (const event of [
    RoomEvent.Reconnected,
    RoomEvent.ParticipantConnected,
    RoomEvent.ParticipantDisconnected,
    RoomEvent.TrackSubscribed,
    RoomEvent.TrackUnsubscribed,
    RoomEvent.TrackMuted,
    RoomEvent.TrackUnmuted,
  ])
    room.on(event, refresh);
  try {
    await room.connect(data.url, data.token);
    for (const track of stream?.getTracks() || []) {
      await room.localParticipant.publishTrack(track, {
        source:
          track.kind === "video"
            ? Track.Source.Camera
            : Track.Source.Microphone,
      });
    }
    refresh();
    return {
      disconnect: () => room.disconnect(),
      switchVideo: async (t) => {
        const video = room.localParticipant.getTrackPublication(
          Track.Source.Camera,
        )?.track;
        if (!video) throw new Error("No video track");
        await video.replaceTrack(t, { userProvidedTrack: true });
      },
    };
  } catch (err) {
    room.disconnect();
    throw err;
  }
}
