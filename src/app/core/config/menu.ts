import { PERMISSIONS as P } from '@/core/models/app-user.model';
import { MenuRouteInfo } from '@/layout/models/MenuRouteInfo';

/**
 * The sidebar, in code: the single place to add a screen to the navigation. Rules:
 *  - a group is a row with `route: null`; its children point at it through `parentId`;
 *  - the `label` is the same string as the route's `data.breadcrumb`;
 *  - `permission` is the code needed to see the entry, the same code the route carries in
 *    `data.permission` and the gateway checks on the calls behind it;
 *  - a group with no visible child is dropped.
 */
const row = (id: number, key: string, label: string, route: string | null, icon: string | null, parentId: number | null, permission?: string): MenuRouteInfo => ({
    id,
    key,
    label,
    route,
    icon,
    parentId,
    permission,
    apipath: null,
    moduleid: null,
    listingMenuKey: null,
    isvisible: true
});

export const MENU: MenuRouteInfo[] = [
    row(1, 'HOME', 'Home', null, null, null),
    row(11, 'HOMEOVW', 'Overview', '/overview', 'pi pi-home', 1, P.overviewView),

    row(2, 'CMP', 'Compliance Management', null, null, null),
    row(21, 'CMPLIB', 'Compliance Library', '/regulatory/library', 'pi pi-book', 2, P.uc2LibraryView),
    row(22, 'CMPRUL', 'Compliance Rule List', '/regulatory/rules', 'pi pi-list', 2, P.uc2LibraryView),

    row(3, 'RUR', 'Regulatory Update Review', null, null, null),
    row(31, 'RURQUE', 'Regulatory Update Queue', '/regulatory/updates', 'pi pi-inbox', 3, P.uc2LibraryView),
    row(32, 'RURMON', 'Regulator Monitoring', '/regulatory/monitoring', 'pi pi-bell', 3, P.uc2LibraryView),
    row(33, 'RURSYN', 'Sync Configuration', '/regulatory/sync', 'pi pi-sync', 3, P.uc2LibraryView),

    row(4, 'ANA', 'Compliance Analysis', null, null, null),
    row(41, 'ANAQUE', 'Analysis Queue', '/analysis/queue', 'pi pi-play-circle', 4, P.uc15AnalysisView),
    row(44, 'ANANEW', 'New Analysis', '/analysis/new', 'pi pi-plus-circle', 4, P.uc15AnalysisAdd),
    row(42, 'ANAREQ', 'Requirement Register', '/analysis/requirements', 'pi pi-check-square', 4, P.uc15AnalysisView),
    row(43, 'ANAACT', 'Activity Register', '/analysis/activities', 'pi pi-list-check', 4, P.uc15AnalysisView),

    row(5, 'POL', 'Policy and Procedure', null, null, null),
    row(50, 'POLHOM', 'Policy Home', '/policy/home', 'pi pi-home', 5, P.uc108PolicyView),
    row(51, 'POLLIB', 'Policies and Procedures', '/policy/library', 'pi pi-file', 5, P.uc108PolicyView),
    row(52, 'POLCHK', 'Compliance Checks', '/policy/checks', 'pi pi-verified', 5, P.uc108PolicyView),
    row(53, 'POLASK', 'Ask the Library', '/policy/ask', 'pi pi-comments', 5, P.uc108AskAdd),
    row(54, 'POLCFG', 'Policy Configuration', '/policy/configuration', 'pi pi-cog', 5, P.uc108PolicyView),

    row(9, 'ADM', 'Administration', null, null, null),
    row(91, 'ADMUSR', 'Users and Roles', '/admin/users', 'pi pi-users', 9, P.usersView),
    row(92, 'ADMSET', 'Application Settings', '/admin/settings', 'pi pi-cog', 9, P.settingsEdit),
    row(93, 'ADMHLT', 'Service Health', '/admin/health', 'pi pi-heart', 9, P.healthView)
];
