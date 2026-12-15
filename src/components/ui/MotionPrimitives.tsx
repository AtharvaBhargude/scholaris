import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useInView, useReducedMotion, type Variants } from 'motion/react';

export const EASE_SETTLE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const containerStagger: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.02,
    },
  },
};

export const itemFadeUp: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.28,
      ease: EASE_SETTLE,
    },
  },
};

interface MotionSectionProps {
  children: ReactNode;
  className?: string;
  delay?: number;
}

export function MotionFadeUp({ children, className = '', delay = 0 }: MotionSectionProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay, ease: EASE_SETTLE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function ScrollReveal({ children, className = '', delay = 0 }: MotionSectionProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.35, delay, ease: EASE_SETTLE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}

export function AnimatedNumber({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  className = '',
}: AnimatedNumberProps) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: true, amount: 0.2 });
  const prefersReduced = useReducedMotion();
  const [displayValue, setDisplayValue] = useState<number>(value);
  const previousValueRef = useRef<number>(0);

  useEffect(() => {
    if (!inView) return;
    if (prefersReduced) {
      setDisplayValue(value);
      previousValueRef.current = value;
      return;
    }

    const startVal = previousValueRef.current;
    const endVal = value;
    const duration = 520;
    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(startVal + (endVal - startVal) * eased);
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        previousValueRef.current = endVal;
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value, inView, prefersReduced]);

  const formatted =
    decimals > 0
      ? displayValue.toFixed(decimals)
      : Math.round(displayValue).toLocaleString();

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

interface AnimatedBarProps {
  percent: number;
  colorClass?: string;
  trackClass?: string;
  heightClass?: string;
  delay?: number;
}

export function AnimatedProgressBar({
  percent,
  colorClass = 'bg-[#2563EB]',
  trackClass = 'bg-[#E2E8F0] dark:bg-[#1E293B]',
  heightClass = 'h-1.5',
  delay = 0.06,
}: AnimatedBarProps) {
  const clamped = Math.max(0, Math.min(100, percent)) / 100;

  return (
    <div className={`w-full overflow-hidden rounded-full ${trackClass} ${heightClass}`}>
      <motion.div
        initial={{ scaleX: 0 }}
        animate={{ scaleX: clamped }}
        transition={{ duration: 0.5, delay, ease: EASE_SETTLE }}
        style={{ transformOrigin: 'left center' }}
        className={`h-full w-full rounded-full ${colorClass}`}
      />
    </div>
  );
}

interface SpringTabsProps<T extends string> {
  tabs: Array<{ id: T; label: string }>;
  activeTab: T;
  onChange: (id: T) => void;
  layoutId: string;
  className?: string;
  equalWidth?: boolean;
}

export function SpringTabs<T extends string>({
  tabs,
  activeTab,
  onChange,
  layoutId,
  className = '',
  equalWidth = false,
}: SpringTabsProps<T>) {
  return (
    <div
      className={`${equalWidth ? 'flex w-full' : 'inline-flex'} items-center gap-1 p-1 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] dark:bg-[#111827] dark:border-[#1E293B] ${className}`}
    >
      {tabs.map((t) => {
        const isActive = activeTab === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onChange(t.id)}
            className={`relative py-1.5 font-medium rounded-md transition-colors z-10 ${
              equalWidth
                ? 'min-w-0 flex-1 px-1 text-[10px] text-center whitespace-normal sm:px-2 sm:text-xs'
                : 'px-3 text-xs whitespace-nowrap shrink-0'
            } ${
              isActive
                ? 'text-[#0F172A] dark:text-white'
                : 'text-[#475569] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-white'
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                className="absolute inset-0 rounded-md bg-white shadow-xs border border-[#E2E8F0]/70 dark:bg-[#0B1120] dark:border-[#1E293B] -z-10"
              />
            )}
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

export function TypingIndicator({ label }: { label: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.2, ease: EASE_SETTLE }}
      className="inline-flex items-center gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-xs text-[#475569] dark:bg-[#0B1120] dark:border-[#1E293B] dark:text-[#94A3B8]"
    >
      <span className="flex items-center gap-1" aria-hidden="true">
        {[0, 1, 2].map((dot) => (
          <motion.span
            key={dot}
            animate={{ y: [0, -3, 0], opacity: [0.45, 1, 0.45] }}
            transition={{
              duration: 0.8,
              repeat: Infinity,
              delay: dot * 0.14,
              ease: 'easeInOut',
            }}
            className="h-1.5 w-1.5 rounded-full bg-[#2563EB]"
          />
        ))}
      </span>
      <span>{label}</span>
    </motion.div>
  );
}

export function MotionReveal({ children, className = '', delay = 0 }: MotionSectionProps) {
  return (
    <MotionFadeUp delay={delay} className={className}>
      {children}
    </MotionFadeUp>
  );
}

export function MotionCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: EASE_SETTLE }}
      className={`rounded-xl border border-[#E2E8F0] bg-white dark:bg-[#111827] dark:border-[#1E293B] ${className}`}
    >
      {children}
    </motion.div>
  );
}

export function MotionButton({
  children,
  className = '',
  type = 'button',
  disabled = false,
  onClick,
}: {
  children: ReactNode;
  className?: string;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <motion.button
      type={type}
      disabled={disabled}
      onClick={onClick}
      whileHover={disabled ? undefined : { y: -1 }}
      whileTap={disabled ? undefined : { scale: 0.98 }}
      transition={{ duration: 0.14, ease: EASE_SETTLE }}
      className={className}
    >
      {children}
    </motion.button>
  );
}

