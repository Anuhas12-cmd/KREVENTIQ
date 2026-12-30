import { memo, useEffect, useRef } from "react";

// The Remotion composition is rendered offline. Only native playback runs here.
export default memo(function Aurora({
  active,
  reduced,
}: {
  active: boolean;
  reduced: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const sync = () => {
      if (!active || document.hidden) video.pause();
      else
        void video.play().catch(() => {
          /* Keep the poster if autoplay is disabled. */
        });
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      video.pause();
    };
  }, [active, reduced]);
  return (
    <div className={active ? "silk" : "silk leaving"} inert aria-hidden="true">
      {reduced ? (
        <img alt="" src="/aurora.webp" />
      ) : (
        <video
          ref={ref}
          muted
          loop
          playsInline
          disablePictureInPicture
          poster="/aurora.webp"
          src="/aurora.mp4"
        />
      )}
    </div>
  );
});
