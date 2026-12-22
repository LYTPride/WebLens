const paths = {
  shell: "M4 6l6 6-6 6M12 18h8",
  refresh: "M20 10a8 8 0 1 0-1 6M20 4v6h-6",
  copy: "M9 9h11v12H9zM15 6V3H4v12h2",
  paste: "M9 5H5v16h14V5h-4M9 3h6v4H9zM9 12h6M9 16h4",
  folder: "M3 6a1 1 0 0 1 1-1h6l2 2h8a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM3 10h18",
  file: "M5 3h9l5 5v13H5zM14 3v6h5M9 13h6M9 17h4",
  up: "M12 20V4m-7 7 7-7 7 7",
  upload: "M12 15V3m-5 5 5-5 5 5M4 16v4h16v-4",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  delete: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7",
  edit: "M13 6l5 5M4 20l5-1L21 7l-5-5L4 14z",
  plus: "M5 12h14M12 5v14",
  collapse: "M9 5l7 7-7 7",
  expand: "M15 5l-7 7 7 7",
};

export function ShellIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}
