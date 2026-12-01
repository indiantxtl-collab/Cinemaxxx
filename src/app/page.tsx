"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import HeroSlider from "@/components/HeroSlider";
import MovieCard from "@/components/MovieCard";
import MovieRow from "@/components/MovieRow";
import ContinueWatchingRow from "@/components/ContinueWatchingRow";
import { useCatalogue } from "@/components/CatalogueProvider";
import { matchesCollection, isPlayableMovie, isUpcomingMovie, type CatalogueMovie } from "@/lib/catalogue";
import { RowSkeletons } from "@/components/Skeletons";
import EmptyState from "@/components/EmptyState";
import Icon, { collectionIcon } from "@/components/Icon";
import Logo from "@/components/Logo";
import ChannelRail from "@/components/ChannelRail";
import Artwork from "@/components/Artwork";

const HOME_RAILS = [
  { id: "trending", slug: "trending", name: "Trending" },
  { id: "movies", slug: "movies", name: "Movies" },
  { id: "new-releases", slug: "new-releases", name: "Latest Releases" },
  { id: "top-rated", slug: "top-rated", name: "Top Rated" },
  { id: "hindi", slug: "hindi", name: "Hindi Cinema" },
  { id: "open-access", slug: "open-access", name: "Open-Access Films" },
  { id: "public-domain", slug: "public-domain", name: "Public-Domain Cinema" },
  { id: "dramas", slug: "dramas", name: "Dramas & Series" },
  { id: "action", slug: "action", name: "Action" },
  { id: "sci-fi", slug: "sci-fi", name: "Sci-Fi" },
  { id: "thriller", slug: "thriller", name: "Thriller" },
  { id: "comedy", slug: "comedy", name: "Comedy" },
  { id: "animation", slug: "animation", name: "Animation & Anime" },
  { id: "documentary", slug: "documentary", name: "Documentaries" },
  { id: "coming-soon", slug: "coming-soon", name: "Coming Soon" },
];

export default function HomePage() {
  const { movies, channels, loading } = useCatalogue();
  const [channelId, setChannelId] = useState<number | null>(null);

  const rows = useMemo(() => {
    return HOME_RAILS.map((rail) => ({
      ...rail,
      movies: movies.filter((movie) => matchesCollection(movie, rail.slug)),
    })).filter((row) => row.movies.length > 0);
  }, [movies]);

  // A channel only reports titles that are available now: announced releases
  // are still "upcoming" and are listed by the Coming Soon collection instead.
  // The same predicate drives the rail, its counts and the filtered list.
  const availableOn = useMemo(
    () => (movie: CatalogueMovie, id: number) =>
      !isUpcomingMovie(movie) && (movie.channels ?? []).some((channel) => channel.id === id && channel.enabled),
    []
  );

  const channelCounts = useMemo(() => {
    const counts: Record<number, number> = {};
    for (const channel of channels) {
      counts[channel.id] = movies.reduce((total, movie) => (availableOn(movie, channel.id) ? total + 1 : total), 0);
    }
    return counts;
  }, [movies, channels, availableOn]);

  const playableMovies = useMemo(() => movies.filter((movie) => isPlayableMovie(movie)), [movies]);

  const channelMovies = useMemo(
    () => (channelId !== null ? movies.filter((movie) => availableOn(movie, channelId)) : []),
    [movies, channelId, availableOn]
  );

  const activeChannel = channelId !== null ? channels.find((channel) => channel.id === channelId) : undefined;

  return (
    <main className="home-shell" id="main-content" tabIndex={-1}>
      <HeroSlider />
      <div className="home-content">
        {channels.length > 0 && (movies.length > 0 || loading) && (
          <ChannelRail channels={channels} active={channelId} counts={channelCounts} onSelect={setChannelId} />
        )}
        {channelId !== null && activeChannel ? (
          <section className="platform-results" aria-label={`${activeChannel.name} titles`}>
            <div className="platform-results-head">
              <span className="platform-results-mark">
                <Artwork src={activeChannel.logoUrl} alt="" className="platform-logo" kind="backdrop" sizes="50px" />
              </span>
              <div className="platform-results-copy">
                <h2>{activeChannel.name}</h2>
                <span role="status">
                  {loading
                    ? "Loading titles…"
                    : `${channelMovies.length} ${channelMovies.length === 1 ? "title" : "titles"} in the library`}
                </span>
              </div>
              <button className="platform-results-reset" type="button" onClick={() => setChannelId(null)}>
                <Icon name="close" />
                <span>Show everything</span>
              </button>
            </div>
            {loading ? (
              <RowSkeletons />
            ) : channelMovies.length ? (
              <div className="movie-grid" role="list">
                {channelMovies.map((movie) => (
                  <MovieCard key={movie.id} movie={movie} />
                ))}
              </div>
            ) : (
              <EmptyState
                title={`Nothing on ${activeChannel.name} yet`}
                description="Titles appear here as soon as the studio adds this channel to them."
                icon="film"
              >
                <button className="cinematic-button button-secondary platform-empty-reset" type="button" onClick={() => setChannelId(null)}>
                  <span className="button-content">
                    <Icon name="arrow-left" />
                    <span>Back to the library</span>
                  </span>
                </button>
              </EmptyState>
            )}
          </section>
        ) : (
          <>
            <ContinueWatchingRow movies={playableMovies} />
            {loading && !movies.length ? (
              <RowSkeletons />
            ) : rows.length ? (
              rows.map((row) => <MovieRow key={row.id} title={row.name} category={row.slug} movies={row.movies} />)
            ) : playableMovies.length > 0 ? (
              <MovieRow title="Movies" category="movies" movies={playableMovies} />
            ) : (
              <EmptyState
                title="Your library is ready"
                description="Titles added in the studio appear here."
                icon={collectionIcon("movies")}
              />
            )}
          </>
        )}
        <footer className="site-footer">
          <Logo />
          <div>
            <Link href="/categories">Explore</Link>
            <Link href="/watchlist">Watchlist</Link>
            <Link href="/gate-keeper">Studio</Link>
          </div>
          <span>© {new Date().getFullYear()} cinemaxxx</span>
          {/* Website-only documents. The Android shell hides this row, so the
              legal section is not surfaced inside the application. */}
          <nav className="site-footer-legal" aria-label="Legal and attribution">
            <Link href="/license">License</Link>
            <Link href="/copyright">Copyright</Link>
            <Link href="/attributions">Attributions</Link>
            <Link href="/disclaimer">Disclaimer</Link>
            <Link href="/privacy">Privacy</Link>
          </nav>
        </footer>
      </div>
    </main>
  );
}
