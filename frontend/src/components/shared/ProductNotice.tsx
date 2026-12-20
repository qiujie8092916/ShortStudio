import { useTranslation } from "react-i18next";
import licenseUrl from "../../../../LICENSE?url";
import noticeUrl from "../../../../NOTICE?url";

const upstream = "https://github.com/ArcReel/ArcReel";
const linkStyle = "break-all text-primary underline underline-offset-4";

export function ProductNotice() {
  const { t } = useTranslation("common");
  return (
    <div className="flex min-w-0 flex-col gap-2 text-sm text-muted-foreground">
      <p>{t("legal_origin")}</p>
      <p>Copyright © 2026 Pollo3470 and ArcReel contributors</p>
      <a className={linkStyle} href={upstream} target="_blank" rel="noopener noreferrer">
        Powered by ArcReel — {upstream}
      </a>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <a className={linkStyle} href={licenseUrl} download="LICENSE.txt">GNU AGPL v3</a>
        <a className={linkStyle} href={noticeUrl} download="NOTICE.txt">NOTICE</a>
      </div>
    </div>
  );
}
