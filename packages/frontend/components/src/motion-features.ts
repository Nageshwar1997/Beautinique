// Motion's features for the components: animations, exit animations and gestures. It is imported
// only through `UiProvider`'s dynamic import, so it lands in a chunk of its own (D-498).
import { domAnimation } from 'motion/react';

export default domAnimation;
