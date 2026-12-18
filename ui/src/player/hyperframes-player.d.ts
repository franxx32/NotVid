// <hyperframes-player> in JSX. The package registers the element but ships no JSX types.
import type { DetailedHTMLProps, HTMLAttributes } from "react";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "hyperframes-player": DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
        src?: string;
        "disable-click-to-play"?: string;
        "disable-fullscreen"?: string;
      };
    }
  }
}
