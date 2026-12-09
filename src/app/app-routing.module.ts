import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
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

const routes: Routes = [
  { path: 'login', component: LoginComponent },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', component: DashboardComponent },
      { path: 'budget', component: BudgetSimulationComponent },
      { path: 'transactions', component: TransactionsComponent },
      { path: 'tracking', component: TrackingComponent },
      { path: 'annual', component: AnnualRecapComponent },
      { path: 'wallets', component: WalletsComponent },
      { path: 'investments', component: InvestmentsComponent },
      { path: 'payday', component: PaydaySettingsComponent },
      { path: 'settings', component: SettingsComponent },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule],
})
export class AppRoutingModule {}
