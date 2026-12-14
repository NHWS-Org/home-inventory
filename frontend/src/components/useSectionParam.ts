import { useLocation, useNavigate } from 'react-router-dom';

export function useSectionParam() {
  const location = useLocation();
  const navigate = useNavigate();
  const section = new URLSearchParams(location.search).get('tab');

  function setSection(value: string | null) {
    if (section === value) return;
    const params = new URLSearchParams(location.search);
    if (value === null) params.delete('tab');
    else params.set('tab', value);
    const query = params.toString();
    void navigate(
      { pathname: location.pathname, search: query ? `?${query}` : '', hash: location.hash },
      { state: location.state, preventScrollReset: true },
    );
  }

  return [section, setSection] as const;
}
