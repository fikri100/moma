import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatChipsModule } from '@angular/material/chips';
import { MatNativeDateModule } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatDialogModule } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatListModule } from '@angular/material/list';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { BudgetItemDialogComponent } from './components/budget-item-dialog.component';
import { ChartCanvasComponent } from './components/chart-canvas.component';
import { ConfirmDialogComponent } from './components/confirm-dialog.component';
import { CreateWorkspaceDialogComponent } from './components/create-workspace-dialog.component';
import { DateRangeDialogComponent } from './components/date-range-dialog.component';
import { InvestmentDialogComponent } from './components/investment-dialog.component';
import { InviteMemberDialogComponent } from './components/invite-member-dialog.component';
import { PaydaySetupDialogComponent } from './components/payday-setup-dialog.component';
import { TransactionDialogComponent } from './components/transaction-dialog.component';
import { WalletDialogComponent } from './components/wallet-dialog.component';
import { RupiahPipe } from './pipes/rupiah.pipe';

const MATERIAL_MODULES = [
  MatBadgeModule,
  MatButtonModule,
  MatCardModule,
  MatCheckboxModule,
  MatChipsModule,
  MatNativeDateModule,
  MatDatepickerModule,
  MatDialogModule,
  MatDividerModule,
  MatFormFieldModule,
  MatIconModule,
  MatInputModule,
  MatListModule,
  MatMenuModule,
  MatProgressBarModule,
  MatSelectModule,
  MatSidenavModule,
  MatSnackBarModule,
  MatTableModule,
  MatTabsModule,
  MatToolbarModule,
  MatTooltipModule,
];

@NgModule({
  declarations: [
    RupiahPipe,
    BudgetItemDialogComponent,
    ChartCanvasComponent,
    ConfirmDialogComponent,
    CreateWorkspaceDialogComponent,
    DateRangeDialogComponent,
    InvestmentDialogComponent,
    InviteMemberDialogComponent,
    TransactionDialogComponent,
    PaydaySetupDialogComponent,
    WalletDialogComponent,
  ],
  imports: [CommonModule, FormsModule, ReactiveFormsModule, ...MATERIAL_MODULES],
  exports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    ...MATERIAL_MODULES,
    RupiahPipe,
    BudgetItemDialogComponent,
    ChartCanvasComponent,
    ConfirmDialogComponent,
    CreateWorkspaceDialogComponent,
    DateRangeDialogComponent,
    InvestmentDialogComponent,
    InviteMemberDialogComponent,
    TransactionDialogComponent,
    PaydaySetupDialogComponent,
    WalletDialogComponent,
  ],
})
export class SharedModule {}
