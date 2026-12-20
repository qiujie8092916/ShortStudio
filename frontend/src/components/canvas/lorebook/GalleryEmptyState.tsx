import { tr } from "@/i18n/studioText";
import { useWorkspace } from "@/components/shorts/StudioContext";
import { useTranslation } from "react-i18next";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import type { AssetSheetType } from "@/types";
import { ASSET_SHEET_TYPE_ICON } from "@/components/assets/asset-type-icons";

export function GalleryEmptyState({ assetType, editable }: { assetType: AssetSheetType; editable: boolean }) {
  const { t } = useTranslation("assets");
  const workspace = useWorkspace();
  const Icon = ASSET_SHEET_TYPE_ICON[assetType];
  return (
    <Empty outlined className="min-h-52 bg-muted/15">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden />
        </EmptyMedia>
        <EmptyTitle>{t(`gallery_empty_title.${assetType}`)}</EmptyTitle>
        {editable && (
          <EmptyDescription>
            {workspace && assetType === "character"
              ? tr("可从其他作品或全局资产选择已有角色，也可以添加新角色。")
              : t(`gallery_empty_hint.${assetType}`)}
          </EmptyDescription>
        )}
      </EmptyHeader>
    </Empty>
  );
}
