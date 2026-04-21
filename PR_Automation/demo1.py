"""
Auto PR demo file.

This file intentionally contains clear "Problem / RootCause / Solution / Testing" notes so the
auto-PR workflow can generate a meaningful PR description from the diff.
"""


def main() -> None:
    """
    Problem:
      - Need a predictable, low-risk change to validate the end-to-end Auto PR workflow.

    RootCause:
      - No structured content existed in the diff for the AI to summarize.

    Solution:
      - Add a small Python module with an example function + structured notes.

    Testing:
      - Push a feature branch and confirm GitHub Actions creates/updates the PR to the default base branch.
    """

    print("Auto PR demo: workflow description content present.")


if __name__ == "__main__":
    main()


# this shows how PR creates automatically