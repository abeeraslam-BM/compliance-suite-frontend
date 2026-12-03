/**
 * One sidebar entry. The shape is the one the System X2 menu components render (a flat list with
 * `parentId` links); `permission` is the standalone addition that MenuService filters on.
 */
export interface MenuRouteInfo {
    id: number;
    key: string;
    label: string;
    route: string | null;
    apipath: string | null;
    icon: string | null;
    parentId: number | null;
    moduleid: number | null;
    listingMenuKey: string | null;
    isvisible: boolean;
    /** Permission code needed to see this entry; missing means every signed-in user. */
    permission?: string;
}
