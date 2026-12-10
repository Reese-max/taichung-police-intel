"use client";

import { useEffect, useState } from "react";
import { fetchPoliceNewsFeed, selectPoliceNews } from "../lib/police-news-feed.js";
import { OLD_NEWS_DASHBOARD_URL, resolveNewsHref } from "../lib/unified-host.js";

export default function PoliceNewsSection() {
  const [items, setItems] = useState([]);
  const [moreHref, setMoreHref] = useState(OLD_NEWS_DASHBOARD_URL);

  useEffect(() => {
    let active = true;
    fetchPoliceNewsFeed().then((feed) => {
      if (active && feed) setItems(selectPoliceNews(feed, ""));
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      setMoreHref(resolveNewsHref(OLD_NEWS_DASHBOARD_URL, window.location.hostname));
    } catch {
      // Keep the old dashboard URL when hostname resolution is unavailable.
    }
  }, []);

  if (items.length === 0) return null;

  return (
    <section className="govintel-police-news" aria-labelledby="govintel-police-news-title">
      <h2 id="govintel-police-news-title">近期警政新聞</h2>
      <p>以下為媒體報導，不是官方資料；只列標題、媒體與日期，請點連結看原文。</p>
      <ul>
        {items.map((item) => (
          <li key={item.url}>
            <a href={item.url} target="_blank" rel="noreferrer">{item.title}</a>
            {` · ${item.publisher} · ${item.date || "日期未提供"}`}
          </li>
        ))}
      </ul>
      <p className="govintel-police-news-more"><a href={moreHref}>看更多警政新聞</a></p>
    </section>
  );
}
