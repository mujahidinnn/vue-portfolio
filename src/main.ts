import { ViteSSG } from "vite-ssg";
import App from "./App.vue";
import { routes, scrollBehavior, syncHead } from "./router";
import "./app.css";

// FontAwesome: only the icons actually used in the app, not the full icon sets
import { library } from "@fortawesome/fontawesome-svg-core";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import {
  faArrowRight,
  faBriefcase,
  faCheck,
  faChevronUp,
  faCopy,
  faDownload,
  faEnvelope,
  faHouse,
  faLayerGroup,
  faLink,
  faMoon,
  faPenNib,
  faSun,
  faUser,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import {
  faDiscord,
  faGithub,
  faInstagram,
  faLinkedin,
  faMedium,
} from "@fortawesome/free-brands-svg-icons";
import { syncThemeColor } from "./theme";

library.add(
  faArrowRight,
  faBriefcase,
  faCheck,
  faChevronUp,
  faCopy,
  faDownload,
  faEnvelope,
  faHouse,
  faLayerGroup,
  faLink,
  faMoon,
  faPenNib,
  faSun,
  faUser,
  faXmark,
  faDiscord,
  faGithub,
  faInstagram,
  faLinkedin,
  faMedium
);

export const createApp = ViteSSG(
  App,
  { routes, scrollBehavior },
  ({ app, router, isClient }) => {
    app.component("FontAwesomeIcon", FontAwesomeIcon);

    // v-inview: menandai elemen (data-active) saat melintas pita tengah layar.
    // Pengganti hover di perangkat sentuh: logo/ikon berwarna mengikuti scroll.
    // Saat prerender (tanpa DOM) direktifnya no-op.
    const inviewObserver = isClient
      ? new IntersectionObserver(
          (entries) => {
            for (const entry of entries)
              (entry.target as HTMLElement).dataset.active = String(entry.isIntersecting);
          },
          { rootMargin: "-35% 0px -35% 0px" }
        )
      : null;
    app.directive("inview", {
      mounted: (el: HTMLElement) => inviewObserver?.observe(el),
      unmounted: (el: HTMLElement) => inviewObserver?.unobserve(el),
    });

    if (isClient) {
      syncThemeColor();
      router.afterEach(syncHead);
    }
  }
);
