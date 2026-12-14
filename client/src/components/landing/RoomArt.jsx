import { useRef } from "react";
import {
  Mic,
  Video,
  PhoneOff,
  MonitorUp,
  Check,
  MousePointer2,
  AudioLines,
  Ellipsis,
} from "lucide-react";

function Face({ alt = false }) {
  const skin = alt ? "#c27850" : "#ffbc91";
  return (
    <svg viewBox="0 0 170 160" aria-hidden>
      <ellipse
        cx="85"
        cy="170"
        rx="65"
        ry="50"
        fill={alt ? "#332155" : "#167965"}
      />
      {alt ? (
        <path d="M40 110Q19 11 85 18Q147 14 132 113Z" fill="#24142e" />
      ) : null}
      <rect x="70" y="91" width="30" height="43" rx="14" fill={skin} />
      <rect x="38" y="70" width="94" height="21" rx="11" fill={skin} />
      <rect x="47" y="29" width="76" height="87" rx="35" fill={skin} />
      {alt ? (
        <path
          d="M42 76Q34 20 86 21Q136 17 127 82Q113 47 80 46Q69 65 42 76"
          fill="#24142e"
        />
      ) : (
        <path
          d="M47 76L43 48Q33 33 55 27Q58 13 80 19Q102 3 114 21Q143 33 122 71L114 46Q82 57 55 50Z"
          fill="#191938"
        />
      )}
      {[69, 101].map((cx) => (
        <g key={cx}>
          <ellipse cx={cx} cy="74" rx="3.4" ry="4.6" fill="#22162d" />
          {!alt && (
            <circle
              cx={cx}
              cy="74"
              r="13"
              stroke="#191938"
              strokeWidth="3"
              fill="none"
            />
          )}
        </g>
      ))}
      {!alt && <path d="M82 74h6" stroke="#191938" strokeWidth="3" />}
      <path
        d="M75 94Q85 104 96 94"
        stroke="#471d2a"
        strokeWidth="3.5"
        fill="none"
        strokeLinecap="round"
      />
      {alt && (
        <g fill="#ffdf68">
          <circle cx="45" cy="92" r="5" />
          <circle cx="125" cy="92" r="5" />
        </g>
      )}
    </svg>
  );
}
export function RoomArt() {
  const stage = useRef(null);
  function point(e) {
    const el = stage.current;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = el.getBoundingClientRect();
    el.style.setProperty(
      "--ry",
      ((e.clientX - box.left) / box.width - 0.5) * 16 + "deg",
    );
    el.style.setProperty(
      "--rx",
      ((e.clientY - box.top) / box.height - 0.5) * -13 + "deg",
    );
  }
  return (
    <div
      className="meet-scene"
      ref={stage}
      aria-hidden
      onPointerMove={point}
      onPointerLeave={() => stage.current.removeAttribute("style")}
    >
      <div className="meet-plane">
        <div className="meet-board">
          <div className="mb-title">
            <span>
              <i /> Design sync
            </span>
            <Ellipsis />
          </div>
          <div className="mb-people">
            <div>
              <Face />
              <b>Sam</b>
            </div>
            <div>
              <Face alt />
              <b>Priya</b>
            </div>
          </div>
          <div className="mb-tools">
            {[Mic, Video, MonitorUp, PhoneOff].map((Icon, i) => (
              <span key={i}>
                <Icon />
              </span>
            ))}
          </div>
        </div>
        <div className="mb-signal">
          <AudioLines /> Live captions
        </div>
        <div className="mb-note">
          <small>Next steps</small>
          <div>
            <Check /> Review wireframes
          </div>
          <div>
            <Check /> Share prototype
          </div>
        </div>
        <div className="mb-pointer">
          <MousePointer2 fill="#5c42de" color="white" />
          <span>Priya</span>
        </div>
        <div className="mb-code">
          <b>&lt;/&gt;</b>
        </div>
      </div>
    </div>
  );
}
