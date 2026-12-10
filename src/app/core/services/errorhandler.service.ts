import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { MessageService } from 'primeng/api';
@Injectable({
    providedIn: 'root'
})
export class ErrorHandlerService {
    private messageService = inject(MessageService);
    handleError(error: HttpErrorResponse) {
        let errorMessage = '';
        if (error.error instanceof ErrorEvent) {
            // Client-side error
            errorMessage = `Client-side error: ${error.error.message}`;
        } else {
            // Server-side error
            if (error.status === 0) {
                errorMessage = 'Unable to reach the server. Please check your internet connection or try again later.';
            } else {
                // The suite's backends do not send RFC 7807 ProblemDetails. UC-2 (FastAPI) and the gateway send
                // {"detail": "..."} and, for an invalid request, {"detail": [{"loc": [...], "msg": "..."}]};
                // UC-15 sends {"error": "...", "request_id": "..."}. Read those shapes first, then ProblemDetails
                // (which has a title), then the HTTP status line, so a toast never reads "Error undefined: undefined".
                const body = error.error;
                if (typeof body?.detail === 'string') {
                    errorMessage = body.detail;
                } else if (Array.isArray(body?.detail)) {
                    errorMessage =
                        body.detail
                            .map((d: any) => d?.msg)
                            .filter(Boolean)
                            .join('; ') || error.message;
                } else if (typeof body?.error === 'string') {
                    errorMessage = body.error;
                } else if (body?.title) {
                    errorMessage = this.parseProblemDetails(body as ProblemDetails);
                } else {
                    errorMessage = error.message;
                }
            }
        }
        this.messageService.add({ severity: 'error', summary: 'Error', detail: errorMessage });
        // Log the error or perform other error handling actions
    }
    private parseProblemDetails(problemDetails: ProblemDetails): string {
        // Customize this method based on your requirements
        let message = `Error ${problemDetails.status}: ${problemDetails.title}`;
        if (problemDetails.detail) {
            message += ` - ${problemDetails.detail}`;
        }
        if (problemDetails.instance) {
            message += ` (Reference: ${problemDetails.instance})`;
        }
        return message;
    }
}
interface ProblemDetails {
    type: string;
    title: string;
    status: number;
    detail: string;
    instance: string;
    [key: string]: any; // Additional fields
}
