// What the simulated AI (AI_MODE=mock) "knows" about the four demo courses.
// The seed uses it to create demo data, and the mock AI uses it to propose
// concepts, questions, hints and feedback. A real model would read the
// uploaded files instead. No database / SQL course content by design.

export type CatalogConcept = {
  name: string;
  emphasized?: boolean;
  /** One-sentence definition. */
  description: string;
  /** True statements about the concept. */
  keyPoints: [string, string, string];
  /** Common wrong beliefs, phrased as (false) statements. */
  pitfalls: [string, string];
  /** Short label of the typical student error. */
  misconception: string;
  /** A harder question written for this concept. */
  challenge: {
    type: "SHORT" | "EXPLANATION" | "CODE";
    prompt: string;
    modelAnswer: string;
  };
  /** A guiding hint that does not reveal the answer. */
  hint: string;
};

export type CatalogMaterial = {
  fileName: string;
  module: string;
  pages: number;
  /** Which pages / slides cover which concept. */
  covers: { concept: string; from: number; to: number }[];
};

export type CatalogCourse = {
  code: string;
  concepts: CatalogConcept[];
  materials: CatalogMaterial[];
};

export const CATALOG: CatalogCourse[] = [
  {
    code: "CSC 1401",
    materials: [
      {
        fileName: "Lecture 03 - Variables and conditionals.pdf",
        module: "Week 3",
        pages: 16,
        covers: [
          { concept: "Variables and data types", from: 2, to: 8 },
          { concept: "Conditionals", from: 9, to: 16 },
        ],
      },
      {
        fileName: "Lecture 05 - Loops and functions.pdf",
        module: "Week 5",
        pages: 20,
        covers: [
          { concept: "Loops", from: 3, to: 11 },
          { concept: "Functions", from: 12, to: 20 },
        ],
      },
      {
        fileName: "Lab sheet 4 - Arrays.pdf",
        module: "Week 6",
        pages: 6,
        covers: [{ concept: "Arrays", from: 1, to: 6 }],
      },
    ],
    concepts: [
      {
        name: "Variables and data types",
        description:
          "A variable is a named memory location whose data type (int, float, char) fixes which values it can hold and how much memory it uses.",
        keyPoints: [
          "A variable must be declared with a type before it is used.",
          "Integer division of two int values discards the fractional part.",
          "A char stores a single character as a small integer code.",
        ],
        pitfalls: [
          "Dividing two int values such as 7 / 2 gives 3.5.",
          "A variable can change its data type after it is declared.",
        ],
        misconception: "Expects integer division to keep the fractional part",
        challenge: {
          type: "SHORT",
          prompt:
            "What does the expression 7 / 2 evaluate to when both operands are int, and why?",
          modelAnswer:
            "It evaluates to 3 because integer division discards the fractional part; at least one operand must be a float or double to get 3.5.",
        },
        hint: "Look at the types of both operands before you look at the operator.",
      },
      {
        name: "Conditionals",
        description:
          "A conditional (if / else if / else) runs a block of code only when its boolean condition is true.",
        keyPoints: [
          "The condition is evaluated first, and only one branch of an if / else chain runs.",
          "== compares two values while = assigns a value.",
          "Conditions can be combined with && (and) and || (or).",
        ],
        pitfalls: [
          "Writing if (x = 5) compares x with 5.",
          "Every branch of an if / else chain runs when the first condition is true.",
        ],
        misconception: "Uses = (assignment) where == (comparison) is needed",
        challenge: {
          type: "EXPLANATION",
          prompt:
            "Explain what goes wrong when a programmer writes if (x = 5) instead of if (x == 5).",
          modelAnswer:
            "The single = assigns 5 to x instead of comparing, so the condition is always true (non-zero) and the branch always runs, and x is changed as a side effect; == is the comparison operator.",
        },
        hint: "Ask yourself whether the expression in the brackets compares or changes the variable.",
      },
      {
        name: "Loops",
        emphasized: true,
        description:
          "A loop repeats a block of code while its condition remains true; a for loop groups the initialisation, condition and update in one line.",
        keyPoints: [
          "A loop for (i = 0; i < n; i++) runs its body exactly n times.",
          "The loop condition is checked before every iteration, including the first.",
          "A loop whose condition never becomes false runs forever.",
        ],
        pitfalls: [
          "A loop for (i = 0; i <= n; i++) runs its body exactly n times.",
          "The loop condition is only checked once, before the loop starts.",
        ],
        misconception:
          "Off-by-one: uses <= where < is needed, so the loop runs once too often",
        challenge: {
          type: "CODE",
          prompt:
            "Write a C for loop that prints every element of an int array a of length n, without reading past the end of the array.",
          modelAnswer:
            'for (int i = 0; i < n; i++) { printf("%d\\n", a[i]); } The index starts at 0 and the condition is i < n, so the last index used is n - 1.',
        },
        hint: "Count by hand how many times the body runs when n is 3, starting from the first index.",
      },
      {
        name: "Functions",
        emphasized: true,
        description:
          "A function is a named, reusable block of code that receives parameters and can return a value to its caller.",
        keyPoints: [
          "Arguments are passed by value in C, so the function works on copies.",
          "A non-void function must return a value on every path.",
          "A function must be declared before it is called.",
        ],
        pitfalls: [
          "Changing a parameter inside a function changes the caller's variable.",
          "A function that computes a result returns it automatically, without a return statement.",
        ],
        misconception: "Missing return statement on some paths of a non-void function",
        challenge: {
          type: "CODE",
          prompt:
            "Write a C function int max(int a, int b) that returns the larger of its two parameters.",
          modelAnswer:
            "int max(int a, int b) { if (a > b) { return a; } return b; } Every path returns a value and the parameters are compared with >.",
        },
        hint: "Check that every possible path through the function ends in a return.",
      },
      {
        name: "Arrays",
        description:
          "An array is a fixed-size sequence of elements of the same type, stored next to each other and accessed by an index that starts at 0.",
        keyPoints: [
          "The valid indexes of an array of length n are 0 to n - 1.",
          "C does not check array bounds, so reading a[n] is undefined behaviour.",
          "The size of an array is fixed when it is declared.",
        ],
        pitfalls: [
          "The last element of an array of length n is a[n].",
          "C stops the program safely when an index is out of range.",
        ],
        misconception: "Reads one element past the end of the array (index n)",
        challenge: {
          type: "EXPLANATION",
          prompt:
            "Explain why accessing a[n] in an array of length n is an error, even though the program may still compile and run.",
          modelAnswer:
            "Valid indexes run from 0 to n - 1, so a[n] is one past the end; C does not check bounds, so the access reads or overwrites unrelated memory, which is undefined behaviour and can crash or silently corrupt data.",
        },
        hint: "Write down the first and last valid index for a small array.",
      },
    ],
  },
  {
    code: "CSC 2302",
    materials: [
      {
        fileName: "Lecture 07 - Algorithm analysis.pdf",
        module: "Week 7",
        pages: 22,
        covers: [
          { concept: "Time complexity", from: 4, to: 9 },
          { concept: "Nested loops", from: 10, to: 15 },
          { concept: "Recursion", from: 16, to: 20 },
          { concept: "Binary trees", from: 21, to: 21 },
        ],
      },
      {
        fileName: "Lecture 08 - Trees and lists.pdf",
        module: "Week 8",
        pages: 18,
        covers: [
          { concept: "Binary trees", from: 2, to: 9 },
          { concept: "Linked lists", from: 10, to: 17 },
        ],
      },
      {
        fileName: "Exercise sheet 4.pdf",
        module: "Week 8",
        pages: 5,
        covers: [
          { concept: "Nested loops", from: 1, to: 3 },
          { concept: "Recursion", from: 4, to: 5 },
        ],
      },
    ],
    concepts: [
      {
        name: "Time complexity",
        emphasized: true,
        description:
          "Time complexity describes how the number of basic operations of an algorithm grows with the input size n, written in Big-O notation.",
        keyPoints: [
          "Big-O keeps only the fastest-growing term and drops constant factors.",
          "A single loop over n elements is O(n).",
          "Binary search on a sorted array is O(log n).",
        ],
        pitfalls: [
          "An algorithm that does 2n + 5 operations is O(2n + 5), not O(n).",
          "Big-O measures the exact running time in seconds.",
        ],
        misconception: "Keeps constants and lower-order terms in Big-O",
        challenge: {
          type: "SHORT",
          prompt:
            "An algorithm performs 3n² + 10n + 7 basic operations. What is its Big-O time complexity, and why?",
          modelAnswer:
            "O(n²), because Big-O keeps only the fastest-growing term n² and drops the constant factor 3 and the lower-order terms.",
        },
        hint: "Which term dominates when n becomes very large?",
      },
      {
        name: "Nested loops",
        emphasized: true,
        description:
          "When one loop runs inside another, the body of the inner loop executes once for every combination of iterations, so the costs multiply.",
        keyPoints: [
          "Two nested loops that each run n times execute the inner body n × n times, which is O(n²).",
          "Two loops written one after the other add their costs: O(n) + O(n) = O(n).",
          "If the inner loop bound depends on the outer index, the total is still about n²/2, which is O(n²).",
        ],
        pitfalls: [
          "Two nested loops that each run n times cost O(n) + O(n) = O(n).",
          "An inner loop always counts as a constant-time step.",
        ],
        misconception: "Adds nested-loop costs instead of multiplying them",
        challenge: {
          type: "EXPLANATION",
          prompt:
            "A loop from 0 to n contains a second loop from 0 to n. Explain the time complexity of the whole fragment.",
          modelAnswer:
            "The inner loop body runs n times for each of the n iterations of the outer loop, so the costs multiply: n × n = n² operations, which is O(n²). They would only add, giving O(n), if the loops were written one after the other.",
        },
        hint: "For one pass of the outer loop, how many times does the inner body run?",
      },
      {
        name: "Recursion",
        description:
          "Recursion solves a problem by having a function call itself on a smaller input until it reaches a base case that is answered directly.",
        keyPoints: [
          "Every recursive function needs a base case that stops the calls.",
          "Each recursive call must move the input closer to the base case.",
          "Each call uses its own stack frame, so very deep recursion can overflow the stack.",
        ],
        pitfalls: [
          "A recursive function stops by itself once the answer is found, without a base case.",
          "The recursive call can use the same input as the original call.",
        ],
        misconception: "Missing or unreachable base case",
        challenge: {
          type: "CODE",
          prompt: "Write a recursive function int factorial(int n) for n ≥ 0.",
          modelAnswer:
            "int factorial(int n) { if (n == 0) { return 1; } return n * factorial(n - 1); } The base case is n == 0 and each recursive call uses the smaller input n - 1.",
        },
        hint: "Decide first which input can be answered without any further call.",
      },
      {
        name: "Binary trees",
        description:
          "A binary tree is a hierarchical structure in which every node has at most two children, called left and right.",
        keyPoints: [
          "In a binary search tree, keys in the left subtree are smaller than the node and keys in the right subtree are larger.",
          "Searching a balanced binary search tree takes O(log n) steps.",
          "An in-order traversal of a binary search tree visits the keys in sorted order.",
        ],
        pitfalls: [
          "Searching any binary search tree always takes O(log n), even when it is unbalanced.",
          "Every node in a binary tree must have exactly two children.",
        ],
        misconception: "Assumes every tree is balanced",
        challenge: {
          type: "EXPLANATION",
          prompt: "Explain why searching a binary search tree can degrade to O(n).",
          modelAnswer:
            "If keys are inserted in sorted order the tree becomes unbalanced and degenerates into a chain like a linked list; its height is n instead of log n, so a search may visit every node, which is O(n).",
        },
        hint: "Draw the tree you get when the keys 1, 2, 3, 4 are inserted in that order.",
      },
      {
        name: "Linked lists",
        description:
          "A linked list stores elements in nodes, where each node holds a value and a pointer to the next node.",
        keyPoints: [
          "Inserting at the head of a linked list takes O(1) time.",
          "Reaching the k-th element requires following k pointers, which is O(n).",
          "The last node points to NULL.",
        ],
        pitfalls: [
          "A linked list gives direct O(1) access to any element by its index.",
          "Inserting at the head requires shifting all existing elements.",
        ],
        misconception: "Treats a linked list like an array with O(1) index access",
        challenge: {
          type: "SHORT",
          prompt:
            "Why is accessing the k-th element of a linked list slower than in an array?",
          modelAnswer:
            "A linked list has no direct index access: you must start at the head and follow k next pointers, which takes O(n) time, while an array computes the address directly in O(1).",
        },
        hint: "Think about what you have to pass through to get from the head to that element.",
      },
    ],
  },
  {
    code: "ACC 2301",
    materials: [
      {
        fileName: "Chapter 1 - The accounting equation.pdf",
        module: "Week 1",
        pages: 12,
        covers: [
          { concept: "Accounting equation", from: 2, to: 7 },
          { concept: "Debits and credits", from: 8, to: 12 },
        ],
      },
      {
        fileName: "Chapter 3 - Accrual accounting.pdf",
        module: "Week 4",
        pages: 18,
        covers: [
          { concept: "Revenue recognition", from: 3, to: 8 },
          { concept: "Accrual vs cash basis", from: 9, to: 13 },
          { concept: "Adjusting entries", from: 14, to: 18 },
        ],
      },
      {
        fileName: "Cafe case study.pdf",
        module: "Week 4",
        pages: 4,
        covers: [
          { concept: "Revenue recognition", from: 1, to: 2 },
          { concept: "Accrual vs cash basis", from: 3, to: 4 },
        ],
      },
    ],
    concepts: [
      {
        name: "Accounting equation",
        description:
          "The accounting equation states that assets equal liabilities plus owner's equity, and it must balance after every transaction.",
        keyPoints: [
          "Every transaction affects at least two accounts and keeps the equation balanced.",
          "Buying equipment with cash changes two assets and leaves total assets unchanged.",
          "Borrowing from a bank increases both assets and liabilities.",
        ],
        pitfalls: [
          "Buying equipment with cash increases total assets.",
          "A transaction can change only one side of the equation.",
        ],
        misconception: "Thinks a purchase paid in cash increases total assets",
        challenge: {
          type: "SHORT",
          prompt:
            "A café borrows 50,000 MAD from a bank. How does this affect the accounting equation?",
          modelAnswer:
            "Assets (cash) increase by 50,000 and liabilities (loan payable) increase by 50,000, so the equation assets = liabilities + equity stays balanced; equity does not change.",
        },
        hint: "Name the two accounts that change, then decide which side of the equation each one is on.",
      },
      {
        name: "Debits and credits",
        description:
          "Debits and credits are the two sides of every journal entry: debits increase assets and expenses, credits increase liabilities, equity and revenue.",
        keyPoints: [
          "In every journal entry, total debits equal total credits.",
          "A debit increases an asset account.",
          "A credit increases a revenue account.",
        ],
        pitfalls: [
          "A credit always means the business received money.",
          "A debit always decreases an account.",
        ],
        misconception: "Treats debit as decrease and credit as increase for every account",
        challenge: {
          type: "SHORT",
          prompt:
            "A café pays 2,000 MAD cash for rent. Which account is debited and which is credited?",
          modelAnswer:
            "Rent expense is debited 2,000 because expenses increase with a debit, and cash is credited 2,000 because the asset cash decreases with a credit.",
        },
        hint: "Decide the type of each account first: asset, liability, equity, revenue or expense.",
      },
      {
        name: "Revenue recognition",
        emphasized: true,
        description:
          "Revenue is recognised when it is earned by delivering the goods or services, not when the cash is received.",
        keyPoints: [
          "Cash received before the service is delivered is recorded as unearned revenue, a liability.",
          "Revenue earned but not yet collected is recorded as accounts receivable.",
          "Revenue is recorded in the period in which the service is performed.",
        ],
        pitfalls: [
          "Revenue is recorded as soon as the customer pays, even if nothing has been delivered.",
          "Cash received in advance is revenue of the current month.",
        ],
        misconception: "Confuses cash receipt with earned revenue",
        challenge: {
          type: "EXPLANATION",
          prompt:
            "A café sells a 600 MAD prepaid card in March for 12 coffees that the customer will drink in April. Explain when the café records the revenue.",
          modelAnswer:
            "In March the café receives cash but has not delivered anything, so it records unearned revenue, a liability. The revenue is earned and recognised in April as the coffees are served, because revenue is recognised when the service is delivered, not when cash is received.",
        },
        hint: "Separate two questions: when did the cash arrive, and when was the coffee actually served?",
      },
      {
        name: "Accrual vs cash basis",
        emphasized: true,
        description:
          "Under the accrual basis, revenues and expenses are recorded when they are earned or incurred; under the cash basis they are recorded only when cash moves.",
        keyPoints: [
          "Accrual accounting matches expenses with the revenues they helped to earn.",
          "Under the cash basis, an unpaid bill is not yet recorded as an expense.",
          "Financial statements prepared under accounting standards use the accrual basis.",
        ],
        pitfalls: [
          "Under the accrual basis an expense is recorded only when it is paid.",
          "The cash basis and the accrual basis always give the same profit.",
        ],
        misconception: "Records expenses only when paid, even under the accrual basis",
        challenge: {
          type: "EXPLANATION",
          prompt:
            "A café receives its December electricity bill in December but pays it in January. Explain in which month the expense is recorded under each basis.",
          modelAnswer:
            "Under the accrual basis the expense is recorded in December, when the electricity was used and the expense was incurred, together with a liability (accounts payable). Under the cash basis it is recorded in January, when the cash is paid.",
        },
        hint: "Ask when the electricity was used, and separately when the cash left the business.",
      },
      {
        name: "Adjusting entries",
        description:
          "Adjusting entries are made at the end of a period to record revenues and expenses in the period they belong to, before the financial statements are prepared.",
        keyPoints: [
          "Adjusting entries never involve the cash account.",
          "Depreciation spreads the cost of a long-lived asset over its useful life.",
          "Each adjusting entry affects one income-statement account and one balance-sheet account.",
        ],
        pitfalls: [
          "Adjusting entries usually record cash received or paid.",
          "The full cost of equipment is an expense in the month it is bought.",
        ],
        misconception: "Includes the cash account in adjusting entries",
        challenge: {
          type: "SHORT",
          prompt:
            "A café prepaid 12,000 MAD for a one-year insurance policy on 1 January. What adjusting entry is needed at the end of January?",
          modelAnswer:
            "Debit insurance expense 1,000 and credit prepaid insurance 1,000, because one month of the twelve-month policy has expired; cash is not involved.",
        },
        hint: "Work out how much of the prepaid amount has been used up in the period.",
      },
    ],
  },
  {
    code: "IR 1301",
    materials: [
      {
        fileName: "Reading 4 - Realism.pdf",
        module: "Week 4",
        pages: 14,
        covers: [
          { concept: "Realism", from: 1, to: 8 },
          { concept: "Balance of power", from: 9, to: 14 },
        ],
      },
      {
        fileName: "Lecture 6 - Institutions and cooperation.pdf",
        module: "Week 6",
        pages: 16,
        covers: [
          { concept: "Liberal institutionalism", from: 2, to: 9 },
          { concept: "Security dilemma", from: 10, to: 13 },
          { concept: "Constructivism", from: 14, to: 16 },
        ],
      },
    ],
    concepts: [
      {
        name: "Realism",
        emphasized: true,
        description:
          "Realism holds that states are the main actors in an anarchic international system and pursue power and security to survive.",
        keyPoints: [
          "Realists assume the international system is anarchic: there is no authority above states.",
          "States act mainly out of self-interest, defined in terms of power and security.",
          "Realists are sceptical that international institutions can constrain powerful states.",
        ],
        pitfalls: [
          "Realism claims that international institutions are the main actors in world politics.",
          "Realists argue that states cooperate mainly because of shared values.",
        ],
        misconception: "Describes realism as a theory of cooperation through institutions",
        challenge: {
          type: "EXPLANATION",
          prompt:
            "In your own words, explain how realists view the role of international institutions.",
          modelAnswer:
            "Realists see institutions as reflecting the interests and power of the strongest states rather than constraining them. Because the system is anarchic and states seek security and relative gains, institutions matter only when powerful states find them useful, and they cannot guarantee cooperation.",
        },
        hint: "Start from what realists assume about anarchy and about who holds power.",
      },
      {
        name: "Liberal institutionalism",
        emphasized: true,
        description:
          "Liberal institutionalism argues that international institutions help states cooperate under anarchy by sharing information, lowering transaction costs and making commitments credible.",
        keyPoints: [
          "Institutions reduce uncertainty by giving states information about each other's behaviour.",
          "Repeated interaction inside institutions makes cheating more costly.",
          "Institutionalists accept that the system is anarchic but argue that cooperation for absolute gains is possible.",
        ],
        pitfalls: [
          "Liberal institutionalism denies that the international system is anarchic.",
          "Institutions work by forcing states to obey with military power.",
        ],
        misconception: "Claims institutionalism rejects anarchy altogether",
        challenge: {
          type: "EXPLANATION",
          prompt: "In your own words, explain how institutions affect state behavior.",
          modelAnswer:
            "Institutions make cooperation easier under anarchy: they provide information that reduces uncertainty, lower the transaction costs of negotiating, create repeated interaction and monitoring that make cheating costly, and so make commitments more credible. States therefore pursue absolute gains through cooperation, although the institutions cannot coerce them.",
        },
        hint: "Think about what makes a state willing to trust that others will keep an agreement.",
      },
      {
        name: "Security dilemma",
        description:
          "The security dilemma is the situation in which one state's efforts to increase its own security make other states feel less secure, leading to arms races and tension nobody intended.",
        keyPoints: [
          "Defensive measures can look offensive to other states because intentions are uncertain.",
          "The dilemma arises from anarchy and uncertainty, not from aggressive intentions.",
          "It can produce an arms race that leaves every state less secure.",
        ],
        pitfalls: [
          "The security dilemma only arises when a state plans to attack its neighbours.",
          "Building more weapons always makes a state more secure.",
        ],
        misconception: "Assumes the dilemma requires aggressive intent",
        challenge: {
          type: "EXPLANATION",
          prompt:
            "Explain why two states that both want only to defend themselves can still end up in an arms race.",
          modelAnswer:
            "Under anarchy neither state can be sure of the other's intentions, so one state's defensive build-up looks like a potential threat. The other responds by arming too, which the first reads as confirmation of the threat; this spiral, the security dilemma, leaves both less secure even though neither intended aggression.",
        },
        hint: "Consider how one state's defensive step looks from the other side of the border.",
      },
      {
        name: "Balance of power",
        description:
          "Balance of power is the idea that states preserve their security by preventing any single state from becoming dominant, through arming themselves or forming alliances.",
        keyPoints: [
          "States can balance internally by building up their own capabilities.",
          "States can balance externally by forming alliances against a rising power.",
          "Bandwagoning means joining the stronger side instead of balancing against it.",
        ],
        pitfalls: [
          "Balance of power means all states have exactly equal military strength.",
          "Bandwagoning is another word for balancing.",
        ],
        misconception: "Confuses balancing with bandwagoning",
        challenge: {
          type: "SHORT",
          prompt: "What is the difference between balancing and bandwagoning?",
          modelAnswer:
            "Balancing means opposing a rising or threatening power by building up capabilities or forming alliances against it; bandwagoning means aligning with the stronger or threatening power instead of opposing it.",
        },
        hint: "Ask which side the weaker state chooses to stand on.",
      },
      {
        name: "Constructivism",
        description:
          "Constructivism argues that international politics is shaped by shared ideas, norms and identities, so state interests are socially constructed rather than fixed.",
        keyPoints: [
          "Constructivists argue that anarchy is what states make of it.",
          "Norms and identities shape what states consider to be their interests.",
          "State interests can change as shared ideas change.",
        ],
        pitfalls: [
          "Constructivism holds that state interests are fixed by the distribution of material power.",
          "Constructivists argue that norms have no effect on state behaviour.",
        ],
        misconception: "Treats state interests as fixed and purely material",
        challenge: {
          type: "EXPLANATION",
          prompt:
            "Explain what constructivists mean by saying that anarchy is what states make of it.",
          modelAnswer:
            "They mean anarchy has no single built-in logic: whether states treat each other as enemies, rivals or friends depends on shared ideas, norms and identities formed through interaction. Because these are socially constructed, state interests and the meaning of anarchy can change over time.",
        },
        hint: "Compare how a state treats an ally and a rival that have the same weapons.",
      },
    ],
  },
];

export function catalogCourse(code: string): CatalogCourse | undefined {
  return CATALOG.find((course) => course.code === code);
}

/** Finds what the mock AI knows about a concept, by name (case-insensitive). */
export function catalogConcept(name: string): CatalogConcept | undefined {
  const wanted = name.trim().toLowerCase();
  for (const course of CATALOG) {
    const match = course.concepts.find((c) => c.name.toLowerCase() === wanted);
    if (match) return match;
  }
  return undefined;
}
