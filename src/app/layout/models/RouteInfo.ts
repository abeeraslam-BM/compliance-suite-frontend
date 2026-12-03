export interface RouteInfo {
    key: string;
    label: string;
    icon: string;
    items: RouteInfo[];
    route: string;
    command?: any;
    /** Config screen tree only: `config_menu.moduleid`, used to look up a module's config fields.
     *  Spelled as RouteInfoDTO.Moduleid serializes it — camelCasing leaves the 'id' lowercase. */
    moduleid?: number | null;
}
