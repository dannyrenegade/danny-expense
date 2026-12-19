// Hash routes (#/lent/ali) work under any subfolder and need nothing from the server.
import { useEffect, useState } from 'preact/hooks';

const current = () => decodeURI(location.hash.replace(/^#/, '')) || '/';

export function useRoute() {
  const [route, setRoute] = useState(current());
  useEffect(() => {
    const onChange = () => {
      setRoute(current());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export const go = (path) => {
  location.hash = path;
};

export const href = (path) => '#' + path;
