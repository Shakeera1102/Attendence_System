export default function BrandLogo({ size = 'md' }) {
  const dims = size === 'lg' ? 'h-12 w-12 rounded-2xl' : 'h-9 w-9 sm:h-10 sm:w-10 rounded-xl';
  const iconDims = size === 'lg' ? 'h-6 w-6' : 'h-5 w-5';

  return (
    <div
      className={`${dims} shrink-0 flex items-center justify-center bg-gradient-to-br from-[#3B82F6] via-[#2563EB] to-[#4F46E5] shadow-md shadow-blue-200/80`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="white"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={iconDims}
      >
        <polyline points="8 7 3 12 8 17" />
        <polyline points="16 7 21 12 16 17" />
        <line x1="13.5" y1="5" x2="10.5" y2="19" />
      </svg>
    </div>
  );
}
