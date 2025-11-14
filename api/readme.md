● How would you scale this to 1000 emails/day?
To scale this the bottleneck is AI parsing the emails. What we can do is seperate this into 2 seperate services. The first service would just pull the emails down from gmail and save them in a queue. The second service would process the email queue and can be scaled horizontially with kubernetes so we can have multiple instances processing the queue at the same time. 

● What happens if the LLM hallucinates data?
Maybe we can have a second ai reviewing the results?

● How do you handle rate limits (Gmail API, LLM API)?
For the gmail api, we would need to make sure we are only polling for new emails at intervals that don't exceed the limit. For the LLM api we can keep track of every LLM request with a timestamp. Before making a new request we can check if our usage in the last minute exceeds our limits and if it does sleep for an amount of time.

● What's your strategy for improving extraction accuracy?
Continuously improving the prompt as new edge cases come up.

● How would you add human review for high-value quotes?
If the quote amount is higher than x, instead of sending the email reply automatically, it can go into an awaiting human approvel state. After a human approves the rate, the email gets sent.