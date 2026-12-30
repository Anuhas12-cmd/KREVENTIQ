// Preserve literal types for the 21st.video metadata used by this composition.
export function defineVideoMeta<
  const T extends {
    spec: "21st.video/1";
    timing: { fps: number; duration: { default: number } };
  },
>(value: T) {
  return value;
}
