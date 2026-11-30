import { THEME_BANNERS } from '../hooks/useEventTheme';

/** Header artwork for a themed event page; renders nothing for the default look. */
export default function ThemeBanner({ themeId }) {
  const banner = THEME_BANNERS[themeId];
  if (!banner) return null;
  return (
    <img
      src={banner.src}
      alt={banner.alt}
      width="1200"
      height="560"
      className="theme-banner mb-4 block h-auto w-full"
    />
  );
}
