import Image from "next/image";
import Link from "next/link";
import { LogoPlate } from "@/components/ui/LogoPlate";

/** Keep the original lettering and the cutouts in the two Mountain Pass lockups. */
export function VisionQuestLogo({ reverse = false, priority = false }: { reverse?: boolean; priority?: boolean }) {
  return (
    <Image
      src={reverse ? "/brand/Reverse.svg" : "/brand/Color.svg"}
      alt="VisionQuest"
      width={240}
      height={51}
      priority={priority}
      className={reverse ? "vq-mark vq-reverse" : "vq-mark"}
    />
  );
}

interface BrandLockupProps {
  href?: string;
  title?: string;
  subtitle?: string;
  /** `bar` is the one-row phone top bar: logos give way before the title, WVAE first. */
  size?: "bar" | "sm" | "md" | "lg";
  theme?: "light" | "dark";
  align?: "left" | "center";
  priority?: boolean;
}

const SIZE_MAP = {
  sm: {
    spokesBound: "max-w-[54px] max-h-[36px]",
    wvaeBound: "max-w-[49px] max-h-[32px]",
    imageWidth: 54,
    imageHeight: 36,
    titleClassName: "text-base",
    subtitleClassName: "text-xs tracking-[0.18em]",
    gapClassName: "gap-2.5",
  },
  md: {
    spokesBound: "max-w-[76px] max-h-[50px]",
    wvaeBound: "max-w-[68px] max-h-[45px]",
    imageWidth: 76,
    imageHeight: 50,
    titleClassName: "text-xl",
    subtitleClassName: "text-xs tracking-[0.2em]",
    gapClassName: "gap-3",
  },
  lg: {
    spokesBound: "max-w-[108px] max-h-[72px]",
    wvaeBound: "max-w-[97px] max-h-[65px]",
    imageWidth: 108,
    imageHeight: 72,
    titleClassName: "text-[1.85rem]",
    subtitleClassName: "text-xs tracking-[0.22em]",
    gapClassName: "gap-4",
  },
} as const;

interface BarLockupProps {
  title: string;
  subtitle: string;
  isDark: boolean;
  priority: boolean;
}

/**
 * The phone top bar's lockup. The title never gives way while a logo shows: the logo box only
 * grows into space the title leaves over (flex-1 from a zero basis, capped at its own width),
 * and it is one 2rem row with overflow hidden, so a logo that does not fit wraps to a second,
 * hidden row. In row-reverse order the last child wraps first, which is WVAE; SPOKES goes next.
 * The first child is a 0.25rem-wide, full-height spacer: with the 0.25rem gap it spaces the
 * logos from the title, and because a row always holds its first item, it is what a too-narrow
 * box keeps, so no logo shows half-clipped. justify-start packs the row toward the title, so
 * SPOKES stays beside it once WVAE has dropped. The logos carry alt="": the title names the
 * link, and a clipped logo must not be read out. This holds at any font or text size, because
 * the browser measures the real title.
 */
function BarLockup({ title, subtitle, isDark, priority }: BarLockupProps) {
  return (
    <div className="flex w-full min-w-0 items-center">
      <div className="flex h-8 min-w-0 max-w-fit flex-1 flex-row-reverse flex-wrap content-start justify-start gap-x-1 overflow-hidden">
        <span aria-hidden="true" className="h-8 w-1" />
        <LogoPlate onDark={isDark}>
          <Image src="/spokes-logo.png" alt="" width={30} height={20} priority={priority} className="h-5 w-auto" />
        </LogoPlate>
        <LogoPlate onDark={isDark}>
          <Image src="/wvae-logo.png" alt="" width={34} height={20} priority={priority} className="h-5 w-auto" />
        </LogoPlate>
      </div>
      <div className="vq-phone-brand min-w-0">
        <p className={`truncate font-display text-sm leading-tight ${isDark ? "text-white" : "text-[var(--ink-strong)]"}`}>
          {title === "VisionQuest" ? <VisionQuestLogo reverse={isDark} priority={priority} /> : title}
        </p>
        <p className={`mt-0.5 truncate text-xs uppercase leading-tight tracking-[0.18em] ${isDark ? "text-white/60" : "text-[var(--ink-muted)]"}`}>
          {subtitle}
        </p>
      </div>
    </div>
  );
}

export default function BrandLockup({
  href,
  title = "VisionQuest",
  subtitle = "Skills for Life",
  size = "md",
  theme = "light",
  align = "left",
  priority = false,
}: BrandLockupProps) {
  const isDark = theme === "dark";
  if (size === "bar") {
    const bar = <BarLockup title={title} subtitle={subtitle} isDark={isDark} priority={priority} />;
    return href ? (
      <Link href={href} className="flex min-h-11 w-full min-w-0 items-center">
        {bar}
      </Link>
    ) : (
      bar
    );
  }
  const sizeConfig = SIZE_MAP[size];
  const stackOnMobile = size !== "sm" || !isDark;
  const wrapperClassName = `${size === "sm" && isDark ? "vq-sidebar-brand" : ""} inline-flex max-w-full items-center ${
    stackOnMobile ? "flex-wrap" : "flex-nowrap"
  } ${sizeConfig.gapClassName} ${
    align === "center" ? "justify-center text-center" : ""
  }`;
  const titleClassName = `font-display leading-none ${sizeConfig.titleClassName} ${
    isDark ? "text-white" : "text-[var(--ink-strong)]"
  }`;
  const subtitleClassName = `mt-1 uppercase ${sizeConfig.subtitleClassName} ${
    isDark ? "text-white/60" : "text-[var(--ink-muted)]"
  }`;

  const content = (
    <div className={wrapperClassName}>
      <div className="flex shrink-0 items-center gap-1.5">
        <LogoPlate onDark={isDark}>
          <Image
            src="/wvae-logo.png"
            alt="WVAE logo"
            width={Math.round(sizeConfig.imageWidth * 0.9)}
            height={Math.round(sizeConfig.imageHeight * 0.9)}
            priority={priority}
            className={`h-auto w-auto object-contain ${sizeConfig.wvaeBound}`}
          />
        </LogoPlate>
        <LogoPlate onDark={isDark}>
          <Image
            src="/spokes-logo.png"
            alt="SPOKES logo"
            width={sizeConfig.imageWidth}
            height={sizeConfig.imageHeight}
            priority={priority}
            className={`h-auto w-auto object-contain ${sizeConfig.spokesBound}`}
          />
        </LogoPlate>
      </div>
      <div className={`min-w-0 ${stackOnMobile ? "basis-full pt-1" : ""}`}>
        <p className={titleClassName}>
          {title === "VisionQuest" ? <VisionQuestLogo reverse={isDark} priority={priority} /> : title}
        </p>
        <p className={subtitleClassName}>{subtitle}</p>
      </div>
    </div>
  );

  if (!href) {
    return content;
  }

  return (
    <Link href={href} className="inline-flex min-h-11 max-w-full items-center">
      {content}
    </Link>
  );
}
