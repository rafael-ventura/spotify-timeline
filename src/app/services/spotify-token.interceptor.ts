import { Injectable } from '@angular/core';
import { HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import { from, Observable, switchMap } from 'rxjs';
import { SpotifyAuthService } from './spotify-auth.service';

/** Adds the (refreshed when needed) bearer token to every Spotify Web API call. */
@Injectable()
export class SpotifyTokenInterceptor implements HttpInterceptor {
  constructor(private auth: SpotifyAuthService) {}

  intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    if (!request.url.startsWith('https://api.spotify.com/')) {
      return next.handle(request);
    }
    return from(this.auth.getValidToken()).pipe(
      switchMap(token => next.handle(
        token ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : request
      ))
    );
  }
}
