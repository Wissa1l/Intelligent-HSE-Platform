const MAJOR_STEPS = Array.from({ length: 21 }, (_, index) => index * 5);
const MINOR_STEPS = Array.from({ length: 51 }, (_, index) => index * 2);

export function GridOverlay() {
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="absolute inset-0 w-full h-full pointer-events-none"
    >
      {MINOR_STEPS.map((value) => (
        <g key={`minor-v-${value}`}>
          <line
            x1={value}
            y1={0}
            x2={value}
            y2={100}
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="0.06"
          />
        </g>
      ))}

      {MINOR_STEPS.map((value) => (
        <g key={`minor-h-${value}`}>
          <line
            x1={0}
            y1={value}
            x2={100}
            y2={value}
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="0.06"
          />
        </g>
      ))}

      {MAJOR_STEPS.map((value) => (
        <g key={`major-v-${value}`}>
          <line
            x1={value}
            y1={0}
            x2={value}
            y2={100}
            stroke="rgba(255,255,255,0.26)"
            strokeWidth="0.12"
          />
          {value < 100 && (
            <text
              x={Math.min(value + 0.5, 97)}
              y={2.8}
              fontSize="1.7"
              fill="rgba(255,255,255,0.96)"
              fontFamily="monospace"
            >
              {value}
            </text>
          )}
        </g>
      ))}

      {MAJOR_STEPS.map((value) => (
        <g key={`major-h-${value}`}>
          <line
            x1={0}
            y1={value}
            x2={100}
            y2={value}
            stroke="rgba(255,255,255,0.26)"
            strokeWidth="0.12"
          />
          {value > 0 && value < 100 && (
            <text
              x={0.5}
              y={Math.min(value - 0.4, 98.5)}
              fontSize="1.7"
              fill="rgba(255,255,255,0.96)"
              fontFamily="monospace"
            >
              {value}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}
