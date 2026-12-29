import type { Metadata } from "next";
import {
  listUngroupedAnime,
  listAnimeGroupCards,
  listAnimeGroupOptions,
  buildAnimeGrid,
} from "@/lib/db";
import { isAdmin } from "@/lib/auth";
import { coverSrc } from "@/lib/images";
import { CoverArt } from "../CoverArt";
import { AnimeView } from "./AnimeView";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Anime" };

const PAGE_TITLE = "Anime";
const OWNER_HANDLE = "ifuxyl";

export default async function Anime() {
  const [anime, groupCards, groupOptions, admin] = await Promise.all([
    listUngroupedAnime(),
    listAnimeGroupCards(),
    listAnimeGroupOptions(),
    isAdmin(),
  ]);
  const entries = buildAnimeGrid(
    anime.map((a) => ({ ...a, image_url: coverSrc(a.image_url) })),
    groupCards.map((g) => ({ ...g, cover_url: coverSrc(g.cover_url) })),
  );

  return (
    <div className="wrap">
      <div className="hline" />

      {/* Banner image lives at public/banner3.jpg */}
      <header className="banner">
        <CoverArt src="/banner3.jpg" alt="" objectPosition="center 12%" phSize="64px" priority />
        <div className="banner-inner">
          <div className="banner-title">
            <span className="eyebrow">{OWNER_HANDLE}</span>
            <h1>{PAGE_TITLE}</h1>
          </div>
        </div>
      </header>

      <div className="hline" />

      <AnimeView entries={entries} groups={groupOptions} admin={admin} />

      <footer className="footer">
        <div className="footer-row">
          <span className="footer-label">Data</span>
          <span>
            Covers &amp; metadata from{" "}
            <a href="https://anilist.co" target="_blank" rel="noreferrer">
              AniList
            </a>
          </span>
        </div>
      </footer>

      <div className="hline" />
    </div>
  );
}
