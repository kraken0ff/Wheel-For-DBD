import { useRef } from 'react';
import { motion as Motion, useMotionTemplate, useMotionValue, useSpring } from 'framer-motion';

/**
 * Interactive 3D perspective card with spring physics and cursor-tracking foil glare.
 */
const TiltCard = ({
  children,
  className = '',
  maxTilt = 14,
  glare = true,
  scaleOnHover = 1.03,
}) => {
  const ref = useRef(null);

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const glareX = useMotionValue(50);
  const glareY = useMotionValue(50);
  const glareOpacity = useMotionValue(0);

  const rotateX = useSpring(rawX, { stiffness: 260, damping: 22, mass: 0.6 });
  const rotateY = useSpring(rawY, { stiffness: 260, damping: 22, mass: 0.6 });
  const smoothGlareOpacity = useSpring(glareOpacity, { stiffness: 200, damping: 24 });

  const glareBg = useMotionTemplate`radial-gradient(circle at ${glareX}% ${glareY}%, rgba(255, 226, 178, 0.34) 0%, rgba(235, 51, 64, 0.14) 32%, transparent 70%)`;

  const handleMove = (e) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;

    rawX.set((0.5 - py) * maxTilt * 2);
    rawY.set((px - 0.5) * maxTilt * 2);
    glareX.set(px * 100);
    glareY.set(py * 100);
    glareOpacity.set(1);
  };

  const handleLeave = () => {
    rawX.set(0);
    rawY.set(0);
    glareOpacity.set(0);
  };

  return (
    <div className="tilt-perspective">
      <Motion.div
        ref={ref}
        className={`tilt-card-body ${className}`}
        style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
        whileHover={{ scale: scaleOnHover }}
        transition={{ scale: { duration: 0.22, ease: [0.22, 1, 0.36, 1] } }}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
      >
        {children}
        {glare && (
          <Motion.div
            className="tilt-glare"
            style={{ background: glareBg, opacity: smoothGlareOpacity }}
            aria-hidden="true"
          />
        )}
      </Motion.div>
    </div>
  );
};

export default TiltCard;
