import { Star } from 'lucide-react';

interface StarsDisplayProps {
  stars: number;
  max?: number;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES = {
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-9 h-9',
};

export function StarsDisplay({ stars, max = 3, size = 'sm' }: StarsDisplayProps) {
  const iconClass = SIZE_CLASSES[size];

  return (
    <div
      className="inline-flex items-center gap-1"
      role="img"
      aria-label={`${stars} de ${max} estrellas`}
    >
      {Array.from({ length: max }, (_, idx) => {
        const filled = idx < stars;
        return (
          <Star
            key={idx}
            aria-hidden="true"
            className={`${iconClass} transition-transform ${
              filled
                ? 'fill-amber-400 text-amber-500 drop-shadow-[0_1px_1px_rgba(217,119,6,0.35)]'
                : 'fill-slate-200 text-slate-300'
            }`}
          />
        );
      })}
    </div>
  );
}
