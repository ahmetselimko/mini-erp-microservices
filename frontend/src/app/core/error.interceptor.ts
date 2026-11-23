import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { NotificationService } from './notification.service';

/** Shows the server's ProblemDetails message for any failed request. */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const notify = inject(NotificationService);
  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      const detail = err.error?.detail ?? err.error?.title ?? (err.status === 0 ? 'Server is not reachable.' : err.message);
      notify.error(detail);
      return throwError(() => err);
    }),
  );
};
