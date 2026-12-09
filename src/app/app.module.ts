import { registerLocaleData } from '@angular/common';
import localeId from '@angular/common/locales/id';
import { LOCALE_ID, NgModule, provideBrowserGlobalErrorListeners } from '@angular/core';
import { MAT_SNACK_BAR_DEFAULT_OPTIONS } from '@angular/material/snack-bar';
import { BrowserModule } from '@angular/platform-browser';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';

import { AppRoutingModule } from './app-routing.module';
import { App } from './app.component';
import { AnnualRecapComponent } from './features/annual/annual-recap.component';
import { LoginComponent } from './features/auth/login.component';
import { BudgetSimulationComponent } from './features/budget/budget-simulation.component';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { InvestmentsComponent } from './features/investments/investments.component';
import { PaydaySettingsComponent } from './features/payday/payday-settings.component';
import { SettingsComponent } from './features/settings/settings.component';
import { TrackingComponent } from './features/tracking/tracking.component';
import { TransactionsComponent } from './features/transactions/transactions.component';
import { WalletsComponent } from './features/wallets/wallets.component';
import { ShellComponent } from './layout/shell.component';
import { SharedModule } from './shared/shared.module';

registerLocaleData(localeId);

@NgModule({
  declarations: [
    App,
    ShellComponent,
    LoginComponent,
    DashboardComponent,
    BudgetSimulationComponent,
    TransactionsComponent,
    TrackingComponent,
    AnnualRecapComponent,
    SettingsComponent,
    WalletsComponent,
    InvestmentsComponent,
    PaydaySettingsComponent,
  ],
  imports: [BrowserModule, SharedModule, AppRoutingModule],
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideAnimationsAsync(),
    { provide: LOCALE_ID, useValue: 'id-ID' },
    {
      provide: MAT_SNACK_BAR_DEFAULT_OPTIONS,
      useValue: { horizontalPosition: 'center', verticalPosition: 'bottom', duration: 3000 },
    },
  ],
  bootstrap: [App],
})
export class AppModule {}
