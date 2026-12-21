# Writing good tests

Read this when you write or change a test, add a test double, or add helper or
cleanup code for tests.

A test exists to catch a specific break. Two principles cover the rest of this
page:

1. Every test names the break it catches.
2. Every test runs the real thing.

Test-first work gives you both: a test written first and seen failing against
real code has already shown it can fail, and it gets a test double only when the
real dependency turns out slow or external.

## 1. Name the break

Before you write the test body, answer: which production change would make this
test fail, and is that change a bug or a decision? A test earns its place by
catching a wrong branch, a missing side effect, a wrong argument, a boundary
case or a broken contract.

**Work out expected values by hand.** Use literals and hand-checked fixtures. A
table of cases with literal expected values is the preferred shape. An expected
value computed by the code under test, or by its helpers, passes whatever that
code does:

```
# Mirror assertion: the same builder computes both sides, so it always passes
expected = build_query(tag="urgent")
assert build_query(tag="urgent") == expected

# Hand-written literal
assert build_query(tag="urgent") == 'tag:"urgent"'
```

**No change detectors.** A test that only an intended decision can fail, such as
a constant's value, the exact wording of a message or a private structure, fires
on every redesign and misses real bugs. Test the behavior that depends on the
decision: not "the retry limit is 5" but "a failing call is retried five times,
and a sixth attempt never happens".

**Behavior, not text.** A test that checks that a script or config contains an
exact line only proves the file is the file. Run the script on controlled input
and check its output, side effects or exit code.

**Your code, not the framework.** Test the contract your code makes at its
edges: the route it registers, the query it sends, the payload it builds. How
the framework or a library behaves is for its maintainers to test. When a
library surprised you, write one narrow test that names the assumption. The same
holds inside your code: constructors, getters, constants and plain forwarding
earn a test only when they validate, normalize, default, derive, enforce
something or cause a side effect. Otherwise check the first result a caller can
see that depends on them.

Before you write the test body:

- Name the production change that would make it fail. If you cannot, design the
  test around a behavior someone can observe.
- If the answer is "the source text changed", run the thing and check what it
  does.
- If only intended decisions can fail it, it is a change detector: test the
  behavior that depends on the decision.
- Make sure the expected value does not come from the code under test. If it
  reuses that code's logic or helpers, replace it with a literal or a
  hand-checked fixture.

## 2. Run the real thing

**Do not assert on a test double.** An assertion about a fake passes when the
fake is there and fails when it is not; it says nothing about your code. Check
what the real component does. If the fake is what you are checking, remove the
fake or remove the assertion.

**Fake at the right level.** Learn every side effect of the real function before
you replace it. Fake the slow or external operation underneath, and keep real
what the test depends on. When unsure, run the test against the real
implementation first and see what actually has to happen. A fake that swallows a
write the code later reads makes the test pass for the wrong reason.

**Make fakes specific.** When arguments, call counts or order are part of the
contract, check them: a fake that accepts anything verifies nothing. Give each
branch (success, error, malformed input) its own fixture, so the wrong branch
cannot satisfy the test.

**Copy real data in full.** A fake response has the whole structure the real one
has, every documented field, not only the fields this test reads. A partial fake
breaks silently when other code reads a missing field: the test passes and the
integration fails.

**Production code holds production methods only.** Cleanup that only tests need
belongs in test helpers, not as a method on a production class. Ask: is this
method called only from tests? Does this class own the resource it cleans up? If
the answers point away from the class, move the code to a test helper.

**Prefer real components to elaborate fakes.** When the fake's setup grows
larger than the test, when fakes lack methods the real components have, or when
tests break because a fake changed, switch to an integration test with the real
components.

Before you add a fake or a test helper:

- List the real function's side effects. Keep the ones the test depends on real,
  and fake the slow or external level below them.
- Give fake responses the full real structure.
- Put a method that only tests call in test helpers, not production code.
- If you are about to assert on the fake itself, remove the fake or the
  assertion.

## Tests ship with the code

The cycle of failing test, least code and cleanup is what makes a change
complete. Ship the tests the behavior needs and only those: trivial code and
prose for people earn none, and a test written only to satisfy a process costs
maintenance for as long as it exists.

## The mutation check

Before you finish, change the production code in your head. For each realistic
change, at least one test should fail:

- a wrong constant or argument;
- the wrong branch taken;
- a missing state change or side effect;
- an empty or default return value;
- missing validation of zero, empty, missing, unauthorized or malformed input.

A change that no test catches marks a behavior with no protection, or a test
that cannot fail.

## Quick reference

| When you                           | Do                                                              |
| ---------------------------------- | --------------------------------------------------------------- |
| Write any test                     | Name the break it catches: a bug, not a decision.               |
| Build an expected value            | Work it out by hand, never with the code under test.            |
| Test a script or document          | Run it and check what it does; never search its text.           |
| Reach for a test of a dependency   | Test your contract at the edge, not the dependency's own rules. |
| Want to assert on a faked element  | Test the real component, or remove the fake.                    |
| Are about to fake a function       | Learn its side effects; fake the slow or external level.        |
| Build a fake response              | Copy the real structure in full.                                |
| Need cleanup that only tests use   | Put it in test helpers.                                         |
| See the fake's setup grow and grow | Switch to an integration test with real components.             |
| Finish a test file                 | Run the mutation check.                                         |

## Warning signs

- Setup and assertion share the same object, so they are always equal.
- The test can fail only through a crash or a missing element.
- The test fails on every intended change and never on an accidental one.
- Expected values are hidden behind loops, builders or helpers.
- The test searches source text, or checks that a removed name stays removed.
- The test would still matter if only the framework were left.
- The test exists for coverage and checks no side effect or result.
- An assertion checks a fake's test id, or fails when the fake is removed.
- A method is called only from test files.
- Fake setup is more than half the test, or you cannot say why the fake is
  needed.
- Something is faked "just to be safe".
