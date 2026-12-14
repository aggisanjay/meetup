import { Link } from "react-router-dom";
import { useUser, useClerk } from "@clerk/react";
import { ArrowRight, Play } from "lucide-react";
import { RoomArt } from "./RoomArt";
import "./room.css";

export function Btn({
  children,
  onClick,
  to,
  variant = "solid",
  className = "",
}) {
  const base = `group inline-flex h-13 items-center justify-center gap-2 rounded-full px-7 text-[15px] font-semibold transition-all duration-300 hover:-translate-y-0.5 cursor-pointer ${className}`;
  const cls =
    variant === "solid"
      ? `${base} bg-primary text-white shadow-[0_12px_30px_-10px_rgba(79,70,229,0.7)] hover:bg-primary-hover hover:shadow-[0_18px_40px_-10px_rgba(79,70,229,0.8)]`
      : `${base} border border-line bg-white text-ink hover:border-primary-border hover:bg-primary-light`;
  if (to && to.startsWith("#"))
    return (
      <a href={to} className={cls}>
        {children}
      </a>
    );
  return to ? (
    <Link to={to} className={cls}>
      {children}
    </Link>
  ) : (
    <button onClick={onClick} className={cls}>
      {children}
    </button>
  );
}

export default function Hero() {
  const { isSignedIn } = useUser();
  const { openSignUp } = useClerk();
  return (
    <section className="room-hero">
      <div className="meet-intro">
        <div className="meet-copy">
          <div className="meet-tag">
            <i />
            Live collaboration
          </div>
          <h1>
            Make the call.
            <br />
            <em>Keep the ideas.</em>
          </h1>
          <p>
            Talk, sketch and code in one shared room. Leave with a searchable
            transcript, decisions and next steps.
          </p>
          <div className="flex flex-wrap gap-3">
            {isSignedIn ? (
              <Btn to="/dashboard">
                Open dashboard <ArrowRight size={17} />
              </Btn>
            ) : (
              <Btn onClick={() => openSignUp()}>
                Start a meeting <ArrowRight size={17} />
              </Btn>
            )}
            <Btn to="#tour" variant="ghost">
              <Play size={15} className="fill-current" /> Take the tour
            </Btn>
          </div>
          <small>Browser based &nbsp; · &nbsp; No installation needed</small>
        </div>
        <RoomArt />
      </div>
    </section>
  );
}
