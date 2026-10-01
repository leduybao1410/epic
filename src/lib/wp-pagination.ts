type WordPressPage<T> = {
  items: T[];
  totalPages: number;
};

/** Fetch every page from a WordPress collection, failing closed on bad paging
 * metadata or a failed page so callers never publish a partial URL set. */
export async function fetchAllWordPressPages<T>(
  fetchPage: (page: number) => Promise<WordPressPage<T>>,
): Promise<T[]> {
  const firstPage = await fetchPage(1);
  if (
    !Number.isInteger(firstPage.totalPages) ||
    firstPage.totalPages < 1 ||
    firstPage.totalPages > 1000
  ) {
    throw new Error("Invalid WordPress pagination metadata");
  }

  const remainingPages = await Promise.all(
    Array.from({ length: firstPage.totalPages - 1 }, (_, index) =>
      fetchPage(index + 2),
    ),
  );

  return [firstPage, ...remainingPages].flatMap(({ items }) => items);
}
