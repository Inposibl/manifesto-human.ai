// An old link names its edition: /manifesto?edition=<edition>#<paragraph>. The host already leads it to the words of that edition.
// Where the files lie on a host without these rules, this script does the same.
const made = new URLSearchParams(location.search).get('edition'), past = '{past}'.split(' ');
if (made && made !== document.documentElement.dataset.edition) location.replace(`${p('/evolution/editions')}${past.includes(made) ? `/${made}` : ''}${location.hash}`);
