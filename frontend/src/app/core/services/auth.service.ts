import { inject, Injectable, Signal, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthResponse } from '../models/auth.model';
import { User, UserRole } from '../models/user.model';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly storageKey = 'tekstac_user';
  private readonly currentUserSignal = signal<User | null>(this.loadFromStorage());

  get currentUser(): Signal<User | null> {
    return this.currentUserSignal.asReadonly();
  }

  get token(): string | null {
    return this.currentUserSignal()?.token ?? null;
  }

  /**
   * Check if token is expired (basic check - JWT tokens contain expiration)
   * Note: This is a simple check. Full validation happens on backend.
   */
  isTokenExpired(): boolean {
    const token = this.token;
    if (!token) return true;
    
    try {
      // Decode JWT payload (base64)
      const payload = JSON.parse(atob(token.split('.')[1]));
      const exp = payload.exp; // Expiration timestamp (seconds)
      const now = Math.floor(Date.now() / 1000); // Current time (seconds)
      
      // Token is expired if current time >= expiration time
      return now >= exp;
    } catch (err) {
      // If we can't decode, assume it's invalid/expired
      console.warn('[auth] Could not decode token, assuming expired');
      return true;
    }
  }

  get isAdmin(): boolean {
    return this.currentUserSignal()?.role === 'ADMIN';
  }

  register(payload: { username: string; email: string; password: string; role?: UserRole }) {
    return this.http
      .post<AuthResponse>(`${environment.apiUrl}/auth/register`, payload)
      .pipe(tap((res) => this.persistUser(res)));
  }

  login(payload: { email: string; password: string }) {
    return this.http
      .post<AuthResponse>(`${environment.apiUrl}/auth/login`, payload)
      .pipe(tap((res) => this.persistUser(res)));
  }

  logout() {
    localStorage.removeItem(this.storageKey);
    this.currentUserSignal.set(null);
  }

  private persistUser(response: AuthResponse) {
    const user: User = {
      userId: response.userId,
      username: response.username,
      email: response.email,
      role: response.role,
      token: response.token
    };
    localStorage.setItem(this.storageKey, JSON.stringify(user));
    this.currentUserSignal.set(user);
  }

  private loadFromStorage(): User | null {
    const payload = localStorage.getItem(this.storageKey);
    return payload ? (JSON.parse(payload) as User) : null;
  }
}


