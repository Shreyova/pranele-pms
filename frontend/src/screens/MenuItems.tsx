import { useCallback, useEffect, useMemo, useState } from "react"
import { SlidersHorizontal, Upload } from "lucide-react"
import { MENU_WRITE_ROLES } from "../components/DishRecipe"
import { menuLook, type DishCost } from "../components/menuLook"
import { ResourceScreen, type ScreenConfig } from "../components/ResourceScreen"
import { Button } from "../components/ui/button"
import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { useT } from "../lib/i18n"
import { listResource } from "../lib/resource"
import { menuItemsConfig } from "./configs"
import MenuImport from "./MenuImport"
import ModifierManager from "./ModifierManager"

interface Outlet { name: string; outlet_name: string }

/** The menu of every outlet, by category. Finance, F&B Manager and Hotel Admin
 *  write it; Front Desk reads it, so it gets no buttons and no Save. */
export default function MenuItems() {
  const { t } = useT()
  const { allowed } = useAuth()
  const canEdit = allowed("Menu Item", "edit_menu", MENU_WRITE_ROLES)
  const [outlets, setOutlets] = useState<Outlet[] | null>(null)
  const [costs, setCosts] = useState<DishCost[] | null>(null)
  const [importing, setImporting] = useState(false)
  const [choices, setChoices] = useState(false)
  // a new number reads the list again, so imported rows show up
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    listResource("POS Outlet", {
      fields: ["name", "outlet_name"], filters: [["property", "=", getCurrentProperty()]],
      orderBy: "outlet_name asc", limit: 100,
    })
      .then((r) => setOutlets(r as unknown as Outlet[]))
      .catch(() => setOutlets([]))
  }, [])

  // refused for someone who may not see stock: the list then has no costs
  const loadCosts = useCallback(() => {
    call<DishCost[]>("kamra.inventory.recipe_overview", { property: getCurrentProperty() })
      .then(setCosts).catch(() => setCosts(null))
  }, [])
  useEffect(loadCosts, [loadCosts, refreshKey])

  const look = useMemo(() => menuLook(
    costs && new Map(costs.map((d) => [d.name, d])),
    new Map((outlets ?? []).map((o) => [o.name, o.outlet_name])),
  ), [costs, outlets])

  const config = useMemo<ScreenConfig>(() => {
    const only = outlets?.length === 1 ? outlets[0].name : undefined
    return {
      ...menuItemsConfig,
      allowCreate: canEdit,
      filters: [{
        field: "outlet", label: "Outlet", linkDoctype: "POS Outlet", labelField: "outlet_name",
        propertyScoped: true, start: only,
      }],
      form: menuItemsConfig.form.map((f) => f.field === "outlet"
        ? { ...f, defaultValue: only, labels: Object.fromEntries((outlets ?? []).map((o) => [o.name, o.outlet_name])) }
        : f),
    }
  }, [canEdit, outlets])

  // the outlets decide what the list opens on
  if (!outlets) return <p className="text-sm text-zinc-500">{t("Loading…")}</p>

  return (
    <>
      <ResourceScreen
        config={config}
        look={look}
        readOnly={!canEdit}
        refreshKey={refreshKey}
        onSaved={loadCosts}
        headerAction={canEdit && (
          <>
            {/* milk, ice, extras: the groups a captain is asked about, set per outlet */}
            <Button variant="outline" className="whitespace-nowrap" onClick={() => setChoices(true)}>
              <SlidersHorizontal className="me-1 size-4" aria-hidden />{t("Choices")}</Button>
            <Button variant="outline" className="whitespace-nowrap" onClick={() => setImporting(true)}>
              <Upload className="me-1 size-4" aria-hidden />{t("Bulk upload menu")}</Button>
          </>
        )}
      />
      {importing && (
        <MenuImport onClose={() => setImporting(false)} onDone={() => setRefreshKey((k) => k + 1)} />
      )}
      {choices && <ModifierManager onClose={() => setChoices(false)} />}
    </>
  )
}
