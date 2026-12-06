import { FirebaseError } from 'firebase/app';

export function getFriendlyErrorMessage(error: unknown, fallback = 'An unexpected error occurred.'): string {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Invalid email or password.';
      case 'auth/user-disabled':
        return 'This account has been deactivated. Contact your administrator.';
      case 'auth/too-many-requests':
        return 'Too many failed attempts. Please wait a few minutes and try again.';
      case 'auth/network-request-failed':
        return 'Network request failed. Please check your internet connection and retry.';
      case 'auth/requires-recent-login':
        return 'For security, please log out and sign back in before changing sensitive credentials.';
      case 'permission-denied':
      case 'functions/permission-denied':
        return error.message || 'You do not have permission to perform this action.';
      case 'unavailable':
      case 'functions/unavailable':
        return 'Service temporarily unavailable. Please verify your connection and retry.';
      case 'already-exists':
      case 'functions/already-exists':
        return error.message || 'This record already exists.';
      case 'storage/unauthorized':
        return 'You are not authorized to upload or access this file.';
      case 'storage/canceled':
        return 'File upload was cancelled.';
      case 'storage/retry-limit-exceeded':
        return 'Upload timed out due to network instability. Please retry.';
      case 'functions/internal':
        return 'Cloud Function call failed (functions/internal). Verify that Firebase Cloud Functions are deployed to your project (requires Blaze plan) and match VITE_FIREBASE_FUNCTIONS_REGION.';
      case 'functions/not-found':
        return 'Cloud Function not found. Deploy functions with: firebase deploy --only functions';
      default:
        if (error.message === 'internal') {
          return 'Cloud Function call failed (internal). Verify that Firebase Cloud Functions are deployed to autoinspect-f305e.';
        }
        return error.message || fallback;
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

