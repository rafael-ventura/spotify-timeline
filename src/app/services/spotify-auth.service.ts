import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { Router } from '@angular/router';
import { environment } from '@environments/environment';

interface TokenInfo {
  token: string;
  refreshToken?: string;
  expiresAt: number;
}

const TOKEN_KEY = 'spotify_token_info';
const VERIFIER_KEY = 'spotify_pkce_verifier';
const STATE_KEY = 'spotify_pkce_state';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';

// Spotify removed the implicit grant flow, so login uses Authorization Code with PKCE.
@Injectable({
  providedIn: 'root'
})
export class SpotifyAuthService {
  private accessTokenSubject = new BehaviorSubject<string | null>(null);
  private refreshing: Promise<string | null> | null = null;

  constructor(private router: Router) {
    this.checkSavedToken();
  }

  get accessToken$(): Observable<string | null> {
    return this.accessTokenSubject.asObservable();
  }

  async login(): Promise<void> {
    const verifier = this.randomString(64);
    const state = this.randomString(16);
    sessionStorage.setItem(VERIFIER_KEY, verifier);
    sessionStorage.setItem(STATE_KEY, state);

    const params = new URLSearchParams({
      client_id: environment.spotify.clientId,
      response_type: 'code',
      redirect_uri: environment.spotify.redirectUri,
      scope: environment.spotify.scopes,
      code_challenge_method: 'S256',
      code_challenge: await this.challengeFor(verifier),
      state,
      show_dialog: 'true',
    });

    window.location.href = `https://accounts.spotify.com/authorize?${params.toString()}`;
  }

  async handleCallback(): Promise<void> {
    const params = new URLSearchParams(window.location.search);
    const error = params.get('error');
    if (error) {
      throw new Error(`Spotify login failed: ${error}`);
    }

    const code = params.get('code');
    const verifier = sessionStorage.getItem(VERIFIER_KEY);
    if (!code || !verifier || params.get('state') !== sessionStorage.getItem(STATE_KEY)) {
      throw new Error('Invalid callback parameters');
    }

    sessionStorage.removeItem(VERIFIER_KEY);
    sessionStorage.removeItem(STATE_KEY);

    await this.requestToken({
      grant_type: 'authorization_code',
      code,
      redirect_uri: environment.spotify.redirectUri,
      code_verifier: verifier,
    });

    window.history.replaceState({}, document.title, '/callback');
  }

  /** Returns a valid access token, refreshing it when it has expired. */
  async getValidToken(): Promise<string | null> {
    const info = this.readToken();
    if (!info) {
      return null;
    }
    if (Date.now() < info.expiresAt) {
      return info.token;
    }
    if (!info.refreshToken) {
      this.clearToken();
      return null;
    }

    this.refreshing ??= this.requestToken({ grant_type: 'refresh_token', refresh_token: info.refreshToken })
      .catch(() => {
        this.clearToken();
        return null;
      })
      .finally(() => (this.refreshing = null));
    return this.refreshing;
  }

  logout(): void {
    this.clearToken();
    this.router.navigate(['/']);
  }

  private checkSavedToken(): void {
    const info = this.readToken();
    if (!info) {
      return;
    }
    if (Date.now() < info.expiresAt) {
      this.accessTokenSubject.next(info.token);
    } else if (info.refreshToken) {
      this.getValidToken();
    } else {
      this.clearToken();
    }
  }

  private async requestToken(body: Record<string, string>): Promise<string> {
    const response = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: environment.spotify.clientId, ...body }),
    });
    const json = await response.json();
    if (!response.ok) {
      throw new Error(`Token request failed: ${json.error_description || json.error || response.status}`);
    }

    const previous = this.readToken();
    const info: TokenInfo = {
      token: json.access_token,
      // Spotify may omit refresh_token on refresh; keep the previous one then.
      refreshToken: json.refresh_token ?? previous?.refreshToken,
      // Refresh one minute early so requests never go out with an expiring token.
      expiresAt: Date.now() + (json.expires_in - 60) * 1000,
    };
    localStorage.setItem(TOKEN_KEY, JSON.stringify(info));
    this.accessTokenSubject.next(info.token);
    return info.token;
  }

  private readToken(): TokenInfo | null {
    const saved = localStorage.getItem(TOKEN_KEY);
    return saved ? JSON.parse(saved) : null;
  }

  private clearToken(): void {
    localStorage.removeItem(TOKEN_KEY);
    this.accessTokenSubject.next(null);
  }

  private randomString(bytes: number): string {
    return this.base64Url(crypto.getRandomValues(new Uint8Array(bytes)));
  }

  private async challengeFor(verifier: string): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    return this.base64Url(new Uint8Array(digest));
  }

  private base64Url(bytes: Uint8Array): string {
    let binary = '';
    bytes.forEach(b => (binary += String.fromCharCode(b)));
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
}
