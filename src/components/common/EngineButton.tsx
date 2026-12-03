import { memo, useLayoutEffect, useRef, type ButtonHTMLAttributes } from "react";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "disabled"> & { startsDisabled?: boolean };

/**
 * A button whose enabled/disabled state is owned by the GIS engine.
 *
 * Why not <button disabled>? React drops clicks on elements whose `disabled`
 * PROP is true — even after the engine enables them in the DOM. So the
 * initial disabled state is set once on the DOM node, and React never
 * touches it again.
 */
export const EngineButton = memo(function EngineButton({ startsDisabled, ...rest }: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (startsDisabled && ref.current) ref.current.disabled = true;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <button type="button" ref={ref} {...rest} />;
});
