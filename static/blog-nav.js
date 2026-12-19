/* Display the source site's Blog links only when Penny has published posts. */
(async () => {
  try {
    const response = await fetch('/api/penny/posts');
    if (!response.ok) return;
    const data = await response.json();
    if (!Array.isArray(data?.posts) || data.posts.length === 0) return;
    document.querySelectorAll('.penny-blog-link').forEach((link) => { link.hidden = false; });
  } catch (error) {
    console.warn('Could not check the Penny blog feed:', error);
  }
})();
