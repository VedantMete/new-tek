import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface ExecuteCodeRequest {
  code: string;
  language: string;
  stdin?: string;
}

export interface ExecuteCodeResponse {
  stdout: string;
  stderr: string;
  success: boolean;
  exitCode: number;
}

@Injectable({ providedIn: 'root' })
export class CodeExecutionService {
  private readonly http = inject(HttpClient);

  executeCode(request: ExecuteCodeRequest): Observable<ExecuteCodeResponse> {
    return this.http.post<ExecuteCodeResponse>(
      `${environment.apiUrl}/execute`,
      request
    );
  }
}

