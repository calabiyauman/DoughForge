import { redirect } from 'next/navigation'

// The assistant is the workspace home page now. Older links and bookmarks land there.
export default function AssistantPage() {
  redirect('/workspace')
}
