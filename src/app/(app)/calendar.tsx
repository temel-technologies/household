import { Redirect } from 'expo-router';

/** The calendar is a view of the home page; keep old links working. */
export default function Calendar() {
  return <Redirect href={{ pathname: '/', params: { view: 'calendar' } }} />;
}
