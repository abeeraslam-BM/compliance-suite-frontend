import { Component, computed, ElementRef, inject, ViewChild } from '@angular/core';
import { MenuItem } from 'primeng/api';
import { Router, RouterModule } from '@angular/router';
import { CommonModule } from '@angular/common';
import { StyleClassModule } from 'primeng/styleclass';
import { LayoutService } from '@/layout/service/layout.service';
import { Ripple } from 'primeng/ripple';
import { InputText } from 'primeng/inputtext';
import { ButtonModule } from 'primeng/button';
import { IconField } from 'primeng/iconfield';
import { InputIcon } from 'primeng/inputicon';
import { FormsModule } from '@angular/forms';
import { AppSidebar } from '@/layout/components/app.sidebar';
import { AppBreadcrumb } from '@/layout/components/app.breadcrumb';
import { LoginService } from '@/core/services/login.service';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { CurrentUserService } from '@/core/services/current-user.service';
import { MenuService } from '../service/app.menu.service';

@Component({
    selector: '[app-topbar]',
    standalone: true,
    imports: [RouterModule, CommonModule, StyleClassModule, FormsModule, Ripple, InputText, ButtonModule, IconField, InputIcon, AppBreadcrumb, AppSidebar, TagModule, TooltipModule],
    template: `
        <div class="topbar-start">
            <button pButton pRipple #menubutton type="button" class="topbar-menubutton p-trigger" text rounded severity="secondary" (click)="onMenuButtonClick()">
                <i class="pi pi-bars"></i>
            </button>

            <div class="topbar-breadcrumb">
                <div app-breadcrumb></div>
            </div>
        </div>
        <div class="layout-topbar-menu-section">
            <div app-sidebar></div>
        </div>
        <div class="topbar-end">
            <ul class="topbar-menu !m-0">
                <li class="!hidden lg:!block">
                    <div
                        class="topbar-search"
                        [ngClass]="{
                            'topbar-search-active': searchBarActive()
                        }"
                    >
                        <p-icon-field>
                            <p-inputicon class="pi pi-search" />
                            <input pInputText #searchinput type="text" name="topbarSearchInput" placeholder="Search" />
                        </p-icon-field>
                    </div>
                </li>

                <!-- Scan X hidden on request
                <li class="profile-item topbar-item">
                    <button pButton pRipple type="button" label="Scan X" icon="pi pi-calendar-clock" class="text-surface-500 dark:text-surface-400 flex-shrink-0" severity="secondary" text rounded (click)="onScanXClick()"></button>
                </li>
                -->

                <li class="profile-item topbar-item">
                    <button pButton pRipple type="button" label="Upcoming Deadlines" icon="pi pi-calendar-clock" class="text-surface-500 dark:text-surface-400 flex-shrink-0" severity="secondary" text rounded></button>
                </li>

                <li class="profile-item topbar-item">
                    <button pButton pRipple type="button" label="Dashboards" icon="pi pi-chart-bar" class="relative text-surface-500 dark:text-surface-400 flex-shrink-0" severity="secondary" text rounded (click)="showDashboards()"></button>
                </li>

                <!-- <li class="profile-item topbar-item">
                    <a pStyleClass="@next" enterFromClass="!hidden" enterActiveClass="animate-scalein" leaveToClass="!hidden" leaveActiveClass="animate-fadeout" [hideOnOutsideClick]="true" class="cursor-pointer">
                          <button pButton pRipple type="button" label="Quick Add" icon="pi pi-plus" class="relative text-surface-500 dark:text-surface-400 flex-shrink-0" severity="secondary" text rounded  ></button>
               
                    </a>

                    <ul class="topbar-menu active-topbar-menu !p-6 w-60 z-50 !hidden rounded">
                        <li
                            *ngFor="let item of addnewmenuitems"
                            role="menuitem"
                            class="!m-0 !mb-4"
                        >
                            <a
                                href="javascript:;"
                                class="flex items-center hover:text-primary-500 duration-200"
                                pStyleClass="@grandparent"
                                enterFromClass="!hidden"
                                enterActiveClass="animate-scalein"
                                leaveToClass="!hidden"
                                leaveActiveClass="animate-fadeout"
                                [hideOnOutsideClick]="true"
                                (click)="navigatetomenu(item.key, item.path)"
                            >
                                <i class="pi pi-fw pi-plus mr-2"></i>
                                <span>{{ item.title || item.key }}</span>
                            </a>
                        </li>
                        <li *ngIf="!addnewmenuitems.length" role="menuitem" class="!m-0">
                            <span class="text-surface-400">No quick add items found.</span>
                        </li>
                    </ul>
                </li> -->
                <li class="ml-1">
                    <button pButton pRipple type="button" icon="pi pi-palette" class="flex-shrink-0 config-button" text rounded (click)="onConfigButtonClick()"></button>
                </li>

                <li class="profile-item topbar-item">
                    <a pStyleClass="@next" enterFromClass="!hidden" enterActiveClass="animate-scalein" leaveToClass="!hidden" leaveActiveClass="animate-fadeout" [hideOnOutsideClick]="true" class="cursor-pointer">
                        <span class="profile-avatar">{{ userInitials() }}</span>
                    </a>

                    <ul class="topbar-menu active-topbar-menu profile-menu !p-0 !m-0 w-[280px] z-50 !hidden">
                        <!-- Identity block -->
                        <li role="none" class="!m-0 !p-4 flex items-center gap-3">
                            <span class="profile-avatar profile-avatar-lg">{{ userInitials() }}</span>
                            <div class="min-w-0 flex-1">
                                <div class="font-semibold text-surface-900 dark:text-surface-0 truncate">{{ userName() }}</div>
                                <div class="text-sm text-surface-500 dark:text-surface-400 truncate">{{ userEmail() }}</div>
                                <div class="flex flex-col items-start gap-1 mt-2">
                                    <div class="flex items-center gap-1">
                                        <p-tag *ngFor="let profile of visibleProfiles()" [value]="profile" severity="info" [rounded]="true" styleClass="profile-tag" />
                                        <p-tag
                                            *ngIf="hiddenProfiles().length"
                                            [value]="'+' + hiddenProfiles().length + ' more'"
                                            severity="info"
                                            [rounded]="true"
                                            styleClass="profile-tag profile-tag-more"
                                            [pTooltip]="hiddenProfilesTooltip()"
                                            tooltipPosition="bottom"
                                            tooltipStyleClass="profile-tooltip"
                                        />
                                    </div>
                                    <p-tag *ngIf="userDepartment()" [value]="userDepartment()!" severity="secondary" [rounded]="true" styleClass="profile-tag" />
                                </div>
                            </div>
                        </li>

                        <li role="none" class="profile-menu-divider !m-0"></li>

                        <!-- Actions -->
                        <li role="menuitem" class="!m-0">
                            <a
                                href="javascript:;"
                                class="profile-menu-link"
                                pStyleClass="@grandparent"
                                enterFromClass="!hidden"
                                enterActiveClass="animate-scalein"
                                leaveToClass="!hidden"
                                leaveActiveClass="animate-fadeout"
                                [hideOnOutsideClick]="true"
                                (click)="onSettingsClick()"
                            >
                                <i class="pi pi-fw pi-cog"></i>
                                <span>Settings</span>
                            </a>
                        </li>

                        <li role="none" class="profile-menu-divider !m-0"></li>

                        <li role="menuitem" class="!m-0">
                            <a
                                href="javascript:;"
                                class="profile-menu-link profile-menu-link-danger"
                                pStyleClass="@grandparent"
                                enterFromClass="!hidden"
                                enterActiveClass="animate-scalein"
                                leaveToClass="!hidden"
                                leaveActiveClass="animate-fadeout"
                                [hideOnOutsideClick]="true"
                                (click)="logout()"
                            >
                                <i class="pi pi-fw pi-sign-out"></i>
                                <span>Logout</span>
                            </a>
                        </li>
                    </ul>
                </li>
            </ul>
        </div>
    `,
    host: {
        class: 'layout-topbar'
    }
})
export class AppTopbar {
    menu: MenuItem[] = [];

    @ViewChild('searchinput') searchInput!: ElementRef<HTMLElement>;

    @ViewChild('menubutton') menuButton!: ElementRef<HTMLElement>;

    @ViewChild(AppSidebar) appSidebar!: AppSidebar;

    el = inject(ElementRef);

    loginService = inject(LoginService);

    router = inject(Router);

    addnewmenuitems: any[] = [];

    formRouteInfo: any[] = [];

    currentUserService = inject(CurrentUserService);

    // Signed-in user, loaded once per session by CurrentUserService.
    userInitials = this.currentUserService.initials;

    userName = computed(() => this.currentUserService.profile()?.name ?? '');

    userEmail = computed(() => this.currentUserService.profile()?.email ?? '');

    userProfiles = computed(() => this.currentUserService.profile()?.profiles ?? []);

    private readonly maxVisibleProfiles = 1;

    visibleProfiles = computed(() => this.userProfiles().slice(0, this.maxVisibleProfiles));

    hiddenProfiles = computed(() => this.userProfiles().slice(this.maxVisibleProfiles));

    /** Plain text, one profile per line; the tooltip renders it via white-space: pre-line. */
    hiddenProfilesTooltip = computed(() => this.hiddenProfiles().join('\n'));

    userDepartment = computed(() => this.currentUserService.profile()?.department ?? null);

    constructor(
        public layoutService: LayoutService,
        public menuService: MenuService
    ) {}

    ngOnInit() {
        this.currentUserService.load().subscribe();

        // this.menuService.getFormRouteInfo().subscribe((data) => {
        //     this.formRouteInfo = data || [];
        //     const dynamicItems = this.formRouteInfo.map((item: any) => ({
        //         ...item,
        //         title: item.title,
        //         path: item.path || "",
        //     }));

        //     // static item
        //     const staticItems = [
        //         { key:'DB', title:'Dashboard Builder', path:'/dashboardbuilder'}
        //     ]

        //     this.addnewmenuitems = [...dynamicItems, ...staticItems]
        //     this.menu = [...this.addnewmenuitems];
        // });
    }

    searchBarActive = computed(() => this.layoutService.layoutState().searchBarActive);

    onMenuButtonClick() {
        this.layoutService.onMenuToggle();
    }

    activateSearch(el: HTMLElement | null = null) {
        this.layoutService.layoutState.update((val) => ({
            ...val,
            searchBarActive: true
        }));
        setTimeout(() => {
            this.searchInput.nativeElement?.focus();
        }, 250);
    }

    deactivateSearch() {
        this.layoutService.layoutState.update((val) => ({
            ...val,
            searchBarActive: false
        }));
    }

    onConfigButtonClick() {
        this.layoutService.showConfigSidebar();
    }

    onScanXClick() {
        this.router.navigate(['/scanx']);
    }
    onSettingsClick() {
        this.router.navigate(['/user-settings']);
    }
    logout() {
        this.loginService.logout();
    }
    showDashboards() {
        this.loginService.showDashboards();
    }
    navigatetomenu(key: string, path?: string | null) {
        const effectivePath = path?.toString().trim();

        if (effectivePath) {
            this.router.navigate([effectivePath], {
                queryParams: {
                    menuId: key,
                    recordId: 0
                }
            });
            return;
        }
    }
}
