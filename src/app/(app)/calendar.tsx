import { Redirect } from 'expo-router';

/** The calendar lives on the home page now; keep old links working. */
export default function Calendar() {
  return <Redirect href="/" />;
}
