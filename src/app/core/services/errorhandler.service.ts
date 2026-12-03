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
                if (error.error) {
                    // Assume error.error is a ProblemDetails object
                    const problemDetails: ProblemDetails = error.error;
                    errorMessage = this.parseProblemDetails(problemDetails);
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
