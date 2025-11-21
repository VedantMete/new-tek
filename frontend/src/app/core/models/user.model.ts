export type UserRole = 'ADMIN' | 'CANDIDATE';

export interface User {
  userId: number;
  username: string;
  email: string;
  role: UserRole;
  token?: string;
}


