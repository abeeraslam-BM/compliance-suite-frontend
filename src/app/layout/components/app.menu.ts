import { Component, ElementRef, inject, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { AppMenuitem } from './app.menuitem';
import { MenuService } from '../service/app.menu.service';

interface MenuItem {
    label?: string;
    icon?: string;
    routerLink?: string[];
    url?: string[];
    target?: '_blank' | '_self' | '_parent' | '_top';
    routerLinkActiveOptions?: { [key: string]: any };
    items?: MenuItem[];
    separator?: boolean;
    visible?: boolean;
    disabled?: boolean;
    command?: (event?: any) => void;
    class?: string;
    style?: string;
    styleClass?: string;
    id?: string;
    urlTarget?: '_blank' | '_self' | '_parent' | '_top';
}

@Component({
    selector: '[app-menu]',
    standalone: true,
    imports: [CommonModule, AppMenuitem, RouterModule],
    template: `<ul class="layout-menu" #menuContainer>
        <ng-container *ngFor="let item of model; let i = index">
            <li app-menuitem *ngIf="!item.separator" [item]="item" [index]="i" [root]="true"></li>
            <li *ngIf="item.separator" class="menu-separator"></li>
        </ng-container>
    </ul>`,
    host: {
        class: 'layout-menu-container'
    }
})
export class AppMenu {
    el: ElementRef = inject(ElementRef);
    @ViewChild('menuContainer') menuContainer!: ElementRef;
    menuService: MenuService = inject(MenuService);
    router: Router = inject(Router);
    model: { label: string; icon: string; command: () => void; key: string; items: any; route: string; separator: boolean }[] = [];

    ngOnInit() {
        this.menuService.getMenuRouteInfo().subscribe((rows) => {
            const visible = rows.filter((r) => r.isvisible);
            const value: any[] = visible.filter((r) => r.parentId == null).map((root) => ({ ...root, items: visible.filter((r) => r.parentId === root.id).map((r) => ({ ...r })) }));

            // UC-02 standalone: no platform Home group (inbox, bucket); the menu is what the mock /api menu returns.
            this.model = [];

            value.forEach((element: any) => {
                if (element.items.length > 0) {
                    element.items.forEach((subelement: any) => {
                        if (subelement.route) {
                            subelement.command = {};
                            subelement.command = () => {
                                this.router.navigate([subelement.route], { queryParams: { menuId: subelement.key } });
                            };
                        }
                        subelement.icon = subelement.icon || 'pi pi-list';
                    });
                } else {
                    element.items = undefined;
                }
                if (element.route) {
                    element.command = {};
                    element.command = () => {
                        this.router.navigate([element.route], { queryParams: { menuId: element.key } });
                    };
                }
                element.icon = element.icon || 'pi pi-list';
                this.model.push(element);
            });
        });
    }
}
