import { UserRole } from './user.model';

export interface AuthResponse {
  userId: number;
  username: string;
  email: string;
  role: UserRole;
  token: string;
}


