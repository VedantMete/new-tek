import { Routes } from '@angular/router';
import { LoginComponent } from './pages/login/login.component';
import { RegisterComponent } from './pages/register/register.component';
import { DashboardComponent } from './pages/dashboard/dashboard.component';
import { AssessmentWorkspaceComponent } from './pages/workspace/assessment-workspace.component';
import { AdminAssessmentsComponent } from './pages/admin/admin-assessments.component';
import { MalpracticeLogsComponent } from './pages/admin/malpractice-logs.component';
import { CandidateResultsComponent } from './pages/admin/candidate-results.component';
import { authGuard } from './core/guards/auth.guard';
import { adminGuard } from './core/guards/admin.guard';

export const routes: Routes = [
  { path: 'login', component: LoginComponent },
  { path: 'register', component: RegisterComponent },
  { path: 'dashboard', component: DashboardComponent, canActivate: [authGuard] },
  {
    path: 'assessment/:id',
    component: AssessmentWorkspaceComponent,
    canActivate: [authGuard]
  },
  {
    path: 'admin/assessments',
    component: AdminAssessmentsComponent,
    canActivate: [authGuard, adminGuard]
  },
  {
    path: 'admin/assessments/edit/:id',
    component: AdminAssessmentsComponent,
    canActivate: [authGuard, adminGuard]
  },
  {
    path: 'admin/malpractice-logs',
    component: MalpracticeLogsComponent,
    canActivate: [authGuard, adminGuard]
  },
  {
    path: 'admin/candidate-results',
    component: CandidateResultsComponent,
    canActivate: [authGuard, adminGuard]
  },
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: '**', redirectTo: 'dashboard' }
];
