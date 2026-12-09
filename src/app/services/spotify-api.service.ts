import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

// Endpoints follow the Spotify Web API rules for development-mode apps (2026):
// playlists are created via /me/playlists, contents live under /playlists/{id}/items,
// and recommendations, audio features and artist top tracks are no longer available.
@Injectable({
  providedIn: 'root'
})
export class SpotifyApiService {
  private baseUrl = 'https://api.spotify.com/v1';

  constructor(private http: HttpClient) {}

  getUserProfile(): Observable<any> {
    return this.http.get(`${this.baseUrl}/me`);
  }

  getTopTracks(timeRange: string): Observable<any[]> {
    return this.http.get(`${this.baseUrl}/me/top/tracks`, {
      params: { limit: '50', time_range: timeRange }
    }).pipe(map((response: any) => response.items));
  }

  getTopArtists(timeRange: string): Observable<any[]> {
    return this.http.get(`${this.baseUrl}/me/top/artists`, {
      params: { limit: '50', time_range: timeRange }
    }).pipe(map((response: any) => response.items));
  }

  createPlaylist(name: string): Observable<any> {
    return this.http.post(`${this.baseUrl}/me/playlists`, {
      name,
      public: false,
      description: 'Created by Spotify Timeline Generator'
    });
  }

  /** Adds tracks in chunks of 100, the API limit per request. */
  async addTracksToPlaylist(playlistId: string, trackUris: string[]): Promise<void> {
    for (let i = 0; i < trackUris.length; i += 100) {
      await this.http.post(
        `${this.baseUrl}/playlists/${playlistId}/items`,
        { uris: trackUris.slice(i, i + 100) }
      ).toPromise();
    }
  }

  /** Stand-in for the removed artist top-tracks endpoint: the artist's first tracks in search. */
  searchArtistTracks(artistName: string, limit = 5): Observable<any[]> {
    return this.http.get(`${this.baseUrl}/search`, {
      params: { q: `artist:"${artistName}"`, type: 'track', limit: String(limit) }
    }).pipe(map((response: any) => response.tracks.items));
  }
}
