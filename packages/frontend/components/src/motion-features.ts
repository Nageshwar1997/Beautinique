// Motion's features for the components: animations, exit animations, gestures, drag and layout
// (a toast is swiped away, the others close up). It is imported
// only through `UiProvider`'s dynamic import, so it lands in a chunk of its own (D-498).
import { domMax } from 'motion/react';

export default domMax;
