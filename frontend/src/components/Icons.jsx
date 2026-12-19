const baseProps = (size, filled = false) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: filled ? 'currentColor' : 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': 'true',
});

export const SearchIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.2-3.2" /></svg>
);

export const MapPinIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.6" /></svg>
);

export const CalendarIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M16 3v4M8 3v4M3 10h18" /></svg>
);

export const UsersIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>
);

export const TagIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M20.6 13.6 11 23.2 1.8 14V3h11l7.8 7.8a2 2 0 0 1 0 2.8Z" /><circle cx="7.2" cy="8.2" r="1.4" /></svg>
);

export const HeartIcon = ({ size = 18, filled = false }) => (
  <svg {...baseProps(size, filled)}><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" /></svg>
);

export const StarIcon = ({ size = 16, filled = false }) => (
  <svg {...baseProps(size, filled)}><path d="m12 2.6 2.9 5.9 6.5.9-4.7 4.6 1.1 6.4-5.8-3-5.8 3 1.1-6.4L2.6 9.4l6.5-.9Z" /></svg>
);

export const ChevronDownIcon = ({ size = 16 }) => (
  <svg {...baseProps(size)}><path d="m6 9 6 6 6-6" /></svg>
);

export const SlidersIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></svg>
);

export const BellIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
);

export const MessageIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4Z" /></svg>
);

export const HomeIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /><path d="M9 22V12h6v10" /></svg>
);

export const GridIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></svg>
);

export const CheckIcon = ({ size = 16 }) => (
  <svg {...baseProps(size)}><path d="m5 12 4 4L19 6" /></svg>
);

export const XIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="m6 6 12 12M18 6 6 18" /></svg>
);

export const ArrowRightIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);

export const BuildingIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M4 21V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v17M15 9h4a1 1 0 0 1 1 1v11M2 21h20" /><path d="M8 7h3M8 11h3M8 15h3" /></svg>
);

export const ShieldIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M12 22s8-3.5 8-10V5l-8-3-8 3v7c0 6.5 8 10 8 10Z" /><path d="m9 12 2 2 4-4" /></svg>
);

export const SparklesIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="m12 3 1.4 4.6L18 9l-4.6 1.4L12 15l-1.4-4.6L6 9l4.6-1.4Z" /><path d="m19 15 .7 2.3L22 18l-2.3.7L19 21l-.7-2.3L16 18l2.3-.7Z" /><path d="m5 3 .7 2.3L8 6l-2.3.7L5 9l-.7-2.3L2 6l2.3-.7Z" /></svg>
);

export const CameraIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M14.5 4 16 7h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h3l1.5-3Z" /><circle cx="12" cy="13" r="4" /></svg>
);

export const TrashIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6M10 11v6M14 11v6" /></svg>
);

export const PlusIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M12 5v14M5 12h14" /></svg>
);

export const SortIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M8 6h13M8 12h9M8 18h5M3 6h.01M3 12h.01M3 18h.01" /></svg>
);

export const CompareIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><rect x="3" y="5" width="7" height="14" rx="2" /><rect x="14" y="5" width="7" height="14" rx="2" /><path d="M12 8v8" /></svg>
);

export const MenuIcon = ({ size = 22 }) => (
  <svg {...baseProps(size)}><path d="M4 6h16M4 12h16M4 18h16" /></svg>
);

export const SunIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
);

export const MoonIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" /></svg>
);

export const RefreshIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></svg>
);

export const DownloadIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M12 3v12M7 10l5 5 5-5" /><path d="M5 21h14" /></svg>
);

export const WalletIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M20 7V6a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15v12H5a2 2 0 0 1-2-2V6" /><path d="M16 13h.01" /></svg>
);

export const TrendingUpIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="m3 17 6-6 4 4 8-8" /><path d="M15 7h6v6" /></svg>
);

export const ClockIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
);

export const FileTextIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7Z" /><path d="M14 2v5h5M9 13h6M9 17h6M9 9h1" /></svg>
);

export const ReceiptIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M5 3v18l3-2 4 2 4-2 3 2V3l-3 2-4-2-4 2Z" /><path d="M9 8h6M9 12h6M9 16h3" /></svg>
);

export const LogOutIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5M21 12H9" /></svg>
);

export const ChevronRightIcon = ({ size = 16 }) => (
  <svg {...baseProps(size)}><path d="m9 6 6 6-6 6" /></svg>
);

export const ChevronLeftIcon = ({ size = 16 }) => (
  <svg {...baseProps(size)}><path d="m15 6-6 6 6 6" /></svg>
);

export const ArrowLeftIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M19 12H5M11 18l-6-6 6-6" /></svg>
);

export const AlertTriangleIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4M12 17h.01" /></svg>
);

export const InfoIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
);

export const EyeIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" /><circle cx="12" cy="12" r="2.6" /></svg>
);

export const PencilIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /><path d="m15 5 4 4" /></svg>
);

export const ExternalLinkIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M15 3h6v6M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg>
);

export const CheckCircleIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><circle cx="12" cy="12" r="9" /><path d="m8.5 12 2.5 2.5 4.5-5" /></svg>
);

export const CompassIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><circle cx="12" cy="12" r="9" /><path d="m16 8-2.2 6.2L8 16l2.2-6Z" /></svg>
);

export const InboxIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M4 4h16l2 10v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4Z" /><path d="M2 14h5l2 3h6l2-3h5" /></svg>
);

export const MegaphoneIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="m3 11 17-7v16L3 13Z" /><path d="M7 14v5a2 2 0 0 0 4 0v-3" /></svg>
);

export const UserIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
);

export const MailIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 7 8 6 8-6" /></svg>
);

export const PhoneIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.2-1.2a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2Z" /></svg>
);

export const SettingsIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></svg>
);

export const ListIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>
);

export const CalendarCheckIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M16 3v4M8 3v4M3 10h18M9 15l2 2 4-4" /></svg>
);

export const LockIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}><rect x="4" y="10" width="16" height="11" rx="2.5" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>
);

export const EyeOffIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}>
    <path d="M3 3l18 18" />
    <path d="M10.6 5.2A10.9 10.9 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.2 6.4A17.5 17.5 0 0 0 2 12s3.5 7 10 7a10.7 10.7 0 0 0 4.1-.8" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
  </svg>
);

export const LogInIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}>
    <path d="M10 17l5-5-5-5M15 12H3" />
    <path d="M13 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5" />
  </svg>
);

export const KeyIcon = ({ size = 18 }) => (
  <svg {...baseProps(size)}>
    <circle cx="8" cy="15" r="4" />
    <path d="m11 12 8-8M17 6l2 2M15 8l2 2" />
  </svg>
);
